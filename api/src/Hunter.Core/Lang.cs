namespace Hunter.Core;

/// <summary>
/// Language of the current request: Serbian (default) or English. The value flows with the async call, like
/// CultureInfo.CurrentUICulture, so services need no extra parameter. Culture itself is left alone on purpose:
/// it would also change how numbers and dates are parsed and formatted.
/// </summary>
public static class Lang
{
    public const string English = "en";

    private static readonly AsyncLocal<bool> Flag = new();

    public static bool IsEnglish => Flag.Value;

    /// <summary>Sets the language from an Accept-Language value; only its first language counts.</summary>
    public static void Set(string? acceptLanguage) => Flag.Value = IsEnglishTag(acceptLanguage);

    /// <summary>Both texts stand next to each other in code, so a change to one shows that the other needs it too.</summary>
    public static string Tr(string sr, string en) => IsEnglish ? en : sr;

    private static bool IsEnglishTag(string? value)
    {
        var first = value?.Split(',', ';')[0].Trim() ?? "";
        return first.Equals(English, StringComparison.OrdinalIgnoreCase) || first.StartsWith(English + "-", StringComparison.OrdinalIgnoreCase);
    }
}
