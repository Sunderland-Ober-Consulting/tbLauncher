// The stand-in twinBASIC.exe of jobs/docs-lanes.job.json: the docs repo's lanes start it as the shipped IDE, and it
// starts `tblaunch ide` on the install it lies in, waits, and ends with its exit code. plan/PLAN-phase4-lanes.md, A1-A4.
//
//   LR_TBLAUNCH   the tblaunch.exe to start
//   LR_SHIM_LOGS  a folder that gets tblaunch's log (its standard output), one file for each start
//
// Every argument is passed as it is, so an option tblaunch refuses is refused (exit 2). --no-save-ide-settings, which
// the docs tools always give, is what keeps the user's IDE state from being written (contract 42). Standard error goes to
// the caller's.
using System;
using System.Diagnostics;
using System.IO;
using System.Text;

static class StandIn
{
    // one argument as CommandLineToArgvW reads it back
    static string Quote(string a)
    {
        if (a.Length > 0 && a.IndexOfAny(new[] { ' ', '\t', '"' }) < 0) return a;
        var s = new StringBuilder("\"");
        int slashes = 0;
        foreach (char c in a)
        {
            if (c == '\\') { slashes++; continue; }
            s.Append('\\', c == '"' ? slashes * 2 + 1 : slashes).Append(c);
            slashes = 0;
        }
        return s.Append('\\', slashes * 2).Append('"').ToString();
    }

    static int Main(string[] args)
    {
        string self = Process.GetCurrentProcess().MainModule.FileName;
        var line = new StringBuilder("ide --ide " + Quote(self));
        string udf = Environment.GetEnvironmentVariable("WEBVIEW2_USER_DATA_FOLDER");
        if (!string.IsNullOrEmpty(udf)) line.Append(" --udf ").Append(Quote(udf));
        foreach (string a in args) line.Append(' ').Append(Quote(a));
        var start = new ProcessStartInfo(Environment.GetEnvironmentVariable("LR_TBLAUNCH"), line.ToString())
        {
            UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true
        };
        string logs = Environment.GetEnvironmentVariable("LR_SHIM_LOGS");
        Directory.CreateDirectory(logs);
        string name = DateTime.Now.ToString("HHmmss-fff") + "-" + Process.GetCurrentProcess().Id + ".log";
        using (var log = new FileStream(Path.Combine(logs, name), FileMode.Create, FileAccess.Write, FileShare.ReadWrite, 1))
        {
            byte[] head = Encoding.UTF8.GetBytes("command line: " + line + "\r\n");
            log.Write(head, 0, head.Length);
            using (Process p = Process.Start(start))
            {
                p.StandardOutput.BaseStream.CopyTo(log, 4096);
                p.WaitForExit();
                byte[] end = Encoding.UTF8.GetBytes("exit code: " + p.ExitCode + "\r\n");
                log.Write(end, 0, end.Length);
                return p.ExitCode;
            }
        }
    }
}
