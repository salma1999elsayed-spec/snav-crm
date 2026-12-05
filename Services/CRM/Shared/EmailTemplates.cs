namespace CRM.Shared
{
    public static class EmailTemplates
    {
        // This is a simple email template for a meeting invitation
        public static string MeetingInvitation(string name, string title, string desc, string from, string to)
        {
            string text = @"
            <html>
                <head>
                    <style>
                        body {
                            font-family: Arial, sans-serif;
                        }
                    </style>
                </head>
                <body>
                    <h1>Meeting Invitation</h1>
                    <p>
                        Dear {0},
                    </p>
                    <p>
                        You have been invited to a meeting today with the following details:
                    </p>
                    <ul>
                        <li><strong>Title:</strong> {1}</li>
                        <li><strong>Description:</strong> {2}</li>
                        <li><strong>From:</strong> {3}</li>
                        <li><strong>To:</strong> {4}</li>
                    </ul>
                    <p>
                        Please confirm your attendance by replying to this email.
                    </p>
                    <p>
                        Regards,
                        <br />
                        The CRM Team
                    </p>
                </body>
            </html>
        ";
            return string.Format(text, name, title, desc, from, to);
        }


        // this is a simple reminder When Activity start
        public static string ActivityReminder(string name, string title, string desc, string from, string to)
        {
            string text = @"
            <html>
                <head>
                    <style>
                        body {
                            font-family: Arial, sans-serif;
                        }
                    </style>
                </head>
                <body>
                    <h1>Activity Reminder</h1>
                    <p>
                        Dear {0},
                    </p>
                    <p>
                        You have an activity today with the following details:
                    </p>
                    <ul>
                        <li><strong>Title:</strong> {1}</li>
                        <li><strong>Description:</strong> {2}</li>
                        <li><strong>From:</strong> {3}</li>
                        <li><strong>To:</strong> {4}</li>
                    </ul>
                    <p>
                        Please make sure you are prepared for the activity.
                    </p>
                    <p>
                        Regards,
                        <br />
                        The CRM Team
                    </p>
                </body>
            </html>
        ";
            return string.Format(text, name, title, desc, from, to);
        }

        // this is a simple reminder When Activity end
        public static string ActivityEndReminder(string name, string title, string desc, string from, string to)
        {
            string text = @"
            <html>
                <head>
                    <style>
                        body {
                            font-family: Arial, sans-serif;
                        }
                    </style>
                </head>
                <body>
                    <h1>Activity End Reminder</h1>
                    <p>
                        Dear {0},
                    </p>
                    <p>
                        You have an activity today with the following details:
                    </p>
                    <ul>
                        <li><strong>Title:</strong> {1}</li>
                        <li><strong>Description:</strong> {2}</li>
                        <li><strong>From:</strong> {3}</li>
                        <li><strong>To:</strong> {4}</li>
                    </ul>
                    <p>
                        Please make sure you have completed the activity.
                    </p>
                    <p>
                        Regards,
                        <br />
                        The CRM Team
                    </p>
                </body>
            </html>
        ";
            return string.Format(text, name, title, desc, from, to);
        }


        //This is a simple email template to tell the customer about the meeting
        public static string MeetingNotification(string customerName, string meetingTitle, string meetingDescription, string meetingDate, string meetingDuration, string meetingLocationOrLink)
        {
            // Ensure `meetingLocationOrLink` is not null or empty
            meetingLocationOrLink = string.IsNullOrEmpty(meetingLocationOrLink) ? "#" : meetingLocationOrLink;

            string text = @"
        <html>
            <head>
                <style>
                    body {{
                        font-family: Arial, sans-serif;
                        line-height: 1.6;
                    }}
                    .container {{
                        max-width: 600px;
                        margin: 0 auto;
                        padding: 20px;
                        border: 1px solid #ddd;
                        border-radius: 8px;
                        background-color: #f9f9f9;
                    }}
                    h1 {{
                        color: #333;
                    }}
                    p {{
                        font-size: 16px;
                    }}
                    ul {{
                        padding-left: 20px;
                    }}
                </style>
            </head>
            <body>
                <div class='container'>
                    <h1>Meeting Notification</h1>
                    <p>Dear {0},</p>
                    <p>We hope this email finds you well. This is a reminder that you have a scheduled meeting with us. Below are the details:</p>
                    <ul>
                        <li><strong>Title:</strong> {1}</li>
                        <li><strong>Description:</strong> {2}</li>
                        <li><strong>Date & Time:</strong> {3}</li>
                        <li><strong>Duration:</strong> {4}</li>
                        <li><strong>Location/Link:</strong> <a href=""{5}"">{5}</a></li>
                    </ul>
                    <p>Please ensure that you are available at the scheduled time. If you have any questions or need to reschedule, feel free to contact us.</p>
                    <p>Looking forward to our discussion.</p>
                    <p>Best regards,</p>
                    <p><strong>CRM Team</strong></p>
                </div>
            </body>
        </html>";

            try
            {
                var result = string.Format(text, customerName, meetingTitle, meetingDescription, meetingDate, meetingDuration, meetingLocationOrLink);
                return result;
            }
            catch (FormatException ex)
            {
                return $"Error formatting email template: {ex.Message}";
            }
        }




    }
}
