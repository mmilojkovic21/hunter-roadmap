using Microsoft.Net.Http.Headers;

namespace Hunter.Api;

/// <summary>
/// Kako browser kešira izgrađeni React u produkciji (deploy/Dockerfile ga stavlja u wwwroot).
/// Lokalno wwwroot ne postoji: frontend servira Vite ili nginx iz web/Dockerfile.
/// </summary>
public static class SpaFiles
{
    /// <summary>
    /// Vite u ime svakog fajla u /assets stavlja heš sadržaja, pa se taj fajl nikad ne menja i može da se čuva
    /// godinu dana. Ostali fajlovi (favicon…) se proveravaju svaki put.
    /// </summary>
    public static readonly StaticFileOptions Assets = new()
    {
        OnPrepareResponse = context => context.Context.Response.Headers[HeaderNames.CacheControl] =
            context.Context.Request.Path.StartsWithSegments("/assets") ? "public, max-age=31536000, immutable" : "no-cache",
    };

    /// <summary>index.html navodi trenutne assets fajlove, pa posle deploy-a browser mora da dobije novi.</summary>
    public static readonly StaticFileOptions IndexPage = new()
    {
        OnPrepareResponse = context => context.Context.Response.Headers[HeaderNames.CacheControl] = "no-cache",
    };
}
