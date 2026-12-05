using System.Diagnostics;

namespace GNavCRM.ServiceRegistrationLibrary
{
    public class HostApplicationLifetimeEventsHostedService : IHostedService
    {
        private readonly IHostApplicationLifetime _hostApplicationLifetime;
        private readonly IWebHostEnvironment _webHostEnvironment;

        public HostApplicationLifetimeEventsHostedService(IHostApplicationLifetime hostApplicationLifetime, IWebHostEnvironment webHostEnvironment)
        {


            _hostApplicationLifetime = hostApplicationLifetime;

            _webHostEnvironment = webHostEnvironment;

        }


        //public HostApplicationLifetimeEventsHostedService(
        //    IHostApplicationLifetime hostApplicationLifetime)
        //    => _hostApplicationLifetime = hostApplicationLifetime;

        public Task StartAsync(CancellationToken cancellationToken)
        {
            _hostApplicationLifetime.ApplicationStarted.Register(OnStarted);
            _hostApplicationLifetime.ApplicationStopping.Register(OnStopping);
            _hostApplicationLifetime.ApplicationStopped.Register(OnStopped);

            return Task.CompletedTask;
        }

        public Task StopAsync(CancellationToken cancellationToken)
            => Task.CompletedTask;

        private async void OnStarted()
        {

            if (_webHostEnvironment.IsDevelopment())
            {
                //await Task.Delay(2000); // Wait for 5 seconds
                try
                {
                    ExecutePowerShellCommand("grpcui -plaintext localhost:5041");

                }
                catch (Exception ex)
                {

                }

            }
        }
        async void ExecutePowerShellCommand(string command)
        {
            // Create a new process start info

            ProcessStartInfo psi = new ProcessStartInfo();
            if (System.Runtime.InteropServices.RuntimeInformation.IsOSPlatform(System.Runtime.InteropServices.OSPlatform.Windows))
            {
                psi.FileName = "powershell.exe";
                psi.Arguments = $"-NoExit -Command \"{command}\"";
            }
            else
            {
                psi.FileName = "/bin/bash";
                psi.Arguments = $"-c \"{command}\"";
            }
            psi.RedirectStandardOutput = true;
            psi.RedirectStandardError = true;
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;

            // Start the process
            Process process = new Process();
            process.StartInfo = psi;
            process.Start();

            // Read the output
            string output = process.StandardOutput.ReadToEnd();
            string error = process.StandardError.ReadToEnd();
            
            // Wait for the process to exit
            process.WaitForExit();
            //await   process.WaitForExitAsync();

            // Display the output
            // You can use this output in your application as needed
            Debug.WriteLine(output);
            Console.WriteLine(output);
        }
        // ...
        private void OnStopping()
        {
            // ...
        }

        private void OnStopped()
        {
            // ...
        }
    }
}
