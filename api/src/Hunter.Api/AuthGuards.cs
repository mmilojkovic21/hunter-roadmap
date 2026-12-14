using System.Threading.RateLimiting;
using Hunter.Api.Services;
using Microsoft.AspNetCore.Identity.Data;

namespace Hunter.Api;

/// <summary>
/// Zaštita prijave i registracije na javnoj instanci (faza 4): ograničenje broja zahteva po IP adresi
/// i registracija koja se može zatvoriti. Zaključavanje naloga posle 5 promašaja radi sam Identity.
/// </summary>
public static class AuthGuards
{
    /// <summary>Kod greške (ProblemDetails `detail`), frontend ga prevodi u poruku (lib/authErrors.ts).</summary>
    public const string TooManyRequests = "TooManyRequests";

    /// <summary>Ključ greške registracije (ValidationProblem), kao kodovi koje vraća Identity.</summary>
    public const string RegistrationClosed = "RegistrationClosed";

    /// <summary>
    /// Fiksni prozor po IP adresi, samo za POST na prijavu i registraciju. Lockout štiti jedan nalog od pogađanja
    /// lozinke, a ovo štiti od probanja mnogo naloga sa iste adrese i od masovne registracije.
    /// Važi samo iza proksija (ForwardedHeaders:Enabled): inače svi zahtevi imaju adresu proksija (nginx u
    /// lokalnom compose-u), pa bi jedan korisnik ili E2E test zaključao sve. Brojanje je u memoriji, dovoljno za jednu instancu.
    /// </summary>
    public static IServiceCollection AddAuthRateLimit(this IServiceCollection services, IConfiguration config)
    {
        var enabled = config.GetValue<bool>("ForwardedHeaders:Enabled");
        var signInPerMinute = config.GetValue("RateLimiting:SignInPerMinute", 10);
        var registrationPerHour = config.GetValue("RateLimiting:RegistrationPerHour", 20);

        return services.AddRateLimiter(o =>
        {
            o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            o.OnRejected = (context, ct) =>
            {
                if (context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retryAfter))
                    context.HttpContext.Response.Headers.RetryAfter = ((int)retryAfter.TotalSeconds).ToString();
                return new ValueTask(TypedResults.Problem(detail: TooManyRequests, statusCode: StatusCodes.Status429TooManyRequests)
                    .ExecuteAsync(context.HttpContext));
            };
            o.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(http =>
            {
                if (!enabled || !HttpMethods.IsPost(http.Request.Method) || http.Connection.RemoteIpAddress is not { } ip)
                    return RateLimitPartition.GetNoLimiter("");
                var path = http.Request.Path;
                if (path.Equals("/api/auth/login", StringComparison.OrdinalIgnoreCase))
                    return RateLimitPartition.GetFixedWindowLimiter("login:" + ip, _ =>
                        new FixedWindowRateLimiterOptions { PermitLimit = signInPerMinute, Window = TimeSpan.FromMinutes(1) });
                if (path.Equals("/api/auth/register", StringComparison.OrdinalIgnoreCase))
                    return RateLimitPartition.GetFixedWindowLimiter("register:" + ip, _ =>
                        new FixedWindowRateLimiterOptions { PermitLimit = registrationPerHour, Window = TimeSpan.FromHours(1) });
                return RateLimitPartition.GetNoLimiter("");
            });
        });
    }

    /// <summary>
    /// Kad je Hunter:RegistrationOpen=false, novi nalozi se ne primaju, osim Admin mejla (Hunter:AdminEmail).
    /// Tako prvi deploy može da krene zatvoren: nema potvrde mejlom, pa bi inače neko mogao da registruje
    /// Admin mejl pre vlasnika. Filter na grupi /api/auth hvata RegisterRequest iz MapIdentityApi.
    /// </summary>
    public static RouteGroupBuilder WithRegistrationGate(this RouteGroupBuilder group) =>
        group.AddEndpointFilter(async (context, next) =>
        {
            var config = context.HttpContext.RequestServices.GetRequiredService<IConfiguration>();
            if (context.Arguments.OfType<RegisterRequest>().FirstOrDefault() is { } register
                && !config.GetValue("Hunter:RegistrationOpen", true)
                && !AccountService.IsConfiguredAdmin(register.Email, config))
            {
                return TypedResults.ValidationProblem(new Dictionary<string, string[]>
                {
                    [RegistrationClosed] = ["Registracija novih naloga je trenutno zatvorena."],
                });
            }
            return await next(context);
        });
}
