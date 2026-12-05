namespace CRM.Contact
{
    /// <summary>
    /// A contact needs a way to reach them: a phone (or mobile) or an email, either one. New Contact and
    /// Edit Contact check it on the page too (contact-reachability.ts), with the same message.
    /// </summary>
    public static class ContactReachability
    {
        public const string Message = "Please provide at least a Phone number or an Email address.";

        public static bool HasPhoneOrEmail(string? phone, string? email, string? mobile) =>
            !string.IsNullOrWhiteSpace(phone) || !string.IsNullOrWhiteSpace(email) || !string.IsNullOrWhiteSpace(mobile);
    }
}
