using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Text;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("小鹿绘境 卸载程序")]
[assembly: AssemblyDescription("卸载 小鹿绘境 · AI 图像工作台（作者 @爆小鹿）")]
[assembly: AssemblyCompany("爆小鹿 (@爆小鹿)")]
[assembly: AssemblyProduct("小鹿绘境")]
[assembly: AssemblyCopyright("Copyright © 2026 爆小鹿 (@爆小鹿)")]
[assembly: AssemblyVersion("1.5.2.0")]
[assembly: AssemblyFileVersion("1.5.2.0")]

namespace XiaoluhuijingUninstaller
{
    internal static class Program
    {
        private const string UninstallRegKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\Xiaoluhuijing";
        private const string LegacyUninstallRegKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\Huijing";
        private static string _logFile = "";

        [STAThread]
        private static int Main(string[] args)
        {
            bool silent = false;
            bool deleteData = false;
            string logArg = null;
            for (int i = 0; i < args.Length; i++)
            {
                if (string.Equals(args[i], "--silent", StringComparison.OrdinalIgnoreCase)) silent = true;
                if (string.Equals(args[i], "--delete-data", StringComparison.OrdinalIgnoreCase)) deleteData = true;
                if (args[i].StartsWith("--log=", StringComparison.OrdinalIgnoreCase)) logArg = args[i].Substring(6);
            }
            _logFile = logArg ?? "";

            string self = Path.GetFullPath(Process.GetCurrentProcess().MainModule.FileName);
            string installDir = Path.GetDirectoryName(self);
            string appDataDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "小鹿绘境");
            string legacyAppDataDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "绘境");
            string desktopLink = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "小鹿绘境.lnk");
            string legacyDesktopLink = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "绘境.lnk");
            string startMenuDir = Environment.GetFolderPath(Environment.SpecialFolder.Programs);
            string startLink = Path.Combine(startMenuDir, "小鹿绘境.lnk");
            string uninstallLink = Path.Combine(startMenuDir, "卸载小鹿绘境.lnk");
            string legacyStartLink = Path.Combine(startMenuDir, "绘境.lnk");
            string legacyUninstallLink = Path.Combine(startMenuDir, "卸载绘境.lnk");
            Log("installDir=" + installDir);
            Log("desktopLink=" + desktopLink + " exists=" + File.Exists(desktopLink));
            Log("startLink=" + startLink + " exists=" + File.Exists(startLink));
            Log("uninstallLink=" + uninstallLink + " exists=" + File.Exists(uninstallLink));

            if (Process.GetProcessesByName("Xiaoluhuijing").Length > 0 || Process.GetProcessesByName("Huijing").Length > 0)
            {
                if (!silent)
                {
                    MessageBox.Show(
                        "请先退出正在运行的「小鹿绘境」，然后再运行卸载程序。",
                        "卸载 小鹿绘境", MessageBoxButtons.OK, MessageBoxIcon.Information);
                }
                return 2;
            }

            if (!silent)
            {
                DialogResult answer = MessageBox.Show(
                    "是否同时删除本地图库、提示词和已保存的 API 设置？\n\n" +
                    "「是」：卸载程序并删除全部本地数据（不可恢复）\n" +
                    "「否」：只卸载程序，保留本地作品与数据\n" +
                    "「取消」：暂不卸载",
                    "卸载 小鹿绘境",
                    MessageBoxButtons.YesNoCancel,
                    MessageBoxIcon.Question,
                    MessageBoxDefaultButton.Button2);

                if (answer == DialogResult.Cancel) return 0;
                deleteData = answer == DialogResult.Yes;
            }

            try
            {
                if (deleteData && Directory.Exists(appDataDir))
                {
                    Directory.Delete(appDataDir, true);
                }
                if (deleteData && Directory.Exists(legacyAppDataDir))
                {
                    Directory.Delete(legacyAppDataDir, true);
                }

                SafeDelete(desktopLink);
                SafeDelete(startLink);
                SafeDelete(uninstallLink);
                SafeDelete(legacyDesktopLink);
                SafeDelete(legacyStartLink);
                SafeDelete(legacyUninstallLink);
                try { Registry.CurrentUser.DeleteSubKeyTree(UninstallRegKey, false); Log("registry removed"); }
                catch (Exception regError) { Log("registry error=" + regError.Message); }
                try { Registry.CurrentUser.DeleteSubKeyTree(LegacyUninstallRegKey, false); }
                catch { }

                if (Directory.Exists(installDir))
                {
                    foreach (string file in Directory.GetFiles(installDir))
                    {
                        if (string.Equals(Path.GetFullPath(file), self, StringComparison.OrdinalIgnoreCase)) continue;
                        try { File.SetAttributes(file, FileAttributes.Normal); File.Delete(file); } catch { }
                    }
                    foreach (string dir in Directory.GetDirectories(installDir))
                    {
                        try { Directory.Delete(dir, true); } catch { }
                    }

                    // The running executable cannot delete itself; let a hidden shell remove the
                    // remaining Uninstall.exe and the now-empty folder right after we exit.
                    string command = "/c ping 127.0.0.1 -n 3 >nul & rmdir /s /q \""
                        + installDir.Replace("\"", "") + "\"";
                    ProcessStartInfo cleanup = new ProcessStartInfo("cmd.exe", command);
                    cleanup.CreateNoWindow = true;
                    cleanup.UseShellExecute = false;
                    cleanup.WindowStyle = ProcessWindowStyle.Hidden;
                    cleanup.WorkingDirectory = Path.GetTempPath();
                    Process.Start(cleanup);
                }

                if (!silent)
                {
                    string message = deleteData
                        ? "「小鹿绘境」已卸载，本地图库、提示词和 API 设置已删除。"
                        : "「小鹿绘境」已卸载，本地作品和数据已保留在：\n" + appDataDir;
                    MessageBox.Show(message, "卸载 小鹿绘境", MessageBoxButtons.OK, MessageBoxIcon.Information);
                }
                return 0;
            }
            catch (Exception error)
            {
                if (!silent)
                {
                    MessageBox.Show(
                        "卸载时遇到问题：" + error.Message,
                        "卸载 小鹿绘境", MessageBoxButtons.OK, MessageBoxIcon.Error);
                }
                return 1;
            }
        }

        private static void SafeDelete(string path)
        {
            try
            {
                if (File.Exists(path))
                {
                    File.SetAttributes(path, FileAttributes.Normal);
                    File.Delete(path);
                    Log("deleted " + path);
                }
            }
            catch (Exception error) { Log("delete error " + path + " => " + error.Message); }
        }

        private static void Log(string message)
        {
            if (string.IsNullOrEmpty(_logFile)) return;
            try { File.AppendAllText(_logFile, message + "\r\n", Encoding.UTF8); }
            catch { }
        }
    }
}
