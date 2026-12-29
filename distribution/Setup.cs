using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Diagnostics;
using System.Drawing;
using System.Windows.Forms;
using System.Reflection;
using System.Security.Cryptography;
using Microsoft.Win32;
using System.Linq;
using System.Net;
using System.Threading;
using System.Threading.Tasks;

[assembly: AssemblyTitle("Hey Nerd Edits")]
[assembly: AssemblyProduct("Hey Nerd Edits")]
[assembly: AssemblyVersion("0.5.2.0")]

static class Setup {
    const string Name = "Hey Nerd Edits", Editor = "Hey Nerd Edits.exe", Helper = "SetupTools.exe";
    const string Version = "0.5.2", Marker = "Hey Nerd Edits installed";
    const string Key = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\HeyNerdEdits";
    const string MediaZip = "ffmpeg-9.1-essentials_build.zip";
    const string MediaHash = "B9BBBB3ACECE000CBEEC994F856649354E52C773807841E78908374B24D658FD";
#if SETUP
    static readonly bool Installer=true;
#else
    static readonly bool Installer=false;
#endif
    static readonly string Local=Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
    static readonly string InstallDir=Path.Combine(Local,"Programs","HeyNerdEdits");
    static readonly string Self=Path.GetDirectoryName(Application.ExecutablePath);
    static readonly string Link=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs),Name+".lnk");
    static readonly string Desktop=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),Name+".lnk");
    static readonly string[] Files={Editor,Helper,"installed.flag","Readme.txt","ThirdPartyNotices.txt","OptionalFeatures.py",@"examples\Last ride.mp4",@"examples\last-ride.jpg"};
    static readonly string[] MediaFiles={"ffmpeg.exe","ffprobe.exe","LICENSE","README.txt"};
    static string Workspace() {
        if(!Installer && File.Exists(Path.Combine(Self,"portable.flag")))return Path.Combine(Self,"Workspace");
        if(!Installer && !File.Exists(Path.Combine(Self,"installed.flag")) && Directory.Exists(Path.Combine(Self,@"..\..\Tools\HeyNerdEdits")))
            return Path.GetFullPath(Path.Combine(Self,@"..\.."));
        return Path.Combine(Local,"HeyNerdEdits","Workspace");
    }
    static string MediaDir() { return Path.Combine(Workspace(),@"Runtime\Media"); }
    static IEnumerable<string> Paths() {
        yield return MediaDir();
        yield return Path.Combine(Installer?InstallDir:Self,"bin");
        foreach(var entry in (Environment.GetEnvironmentVariable("PATH")??"").Split(';')) {
            string dir=entry.Trim(' ','"');
            if(dir.Length>2 && dir[1]==':' && dir[2]=='\\')yield return dir;
        }
    }
    static string Quote(string s){ return "\""+s+"\""; }
    static bool WebView() {
        foreach(string hive in new[]{@"HKEY_LOCAL_MACHINE\SOFTWARE\WOW6432Node\",@"HKEY_CURRENT_USER\Software\"}){
            string v=Registry.GetValue(hive+@"Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}","pv","") as string;
            if(!String.IsNullOrEmpty(v)&&v!="0.0.0.0")return true;
        }
        return false;
    }
    static bool Compatible(string exe) {
        try {
            if(!File.Exists(exe))return false;
            var info=new ProcessStartInfo(exe,"-version"){UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,RedirectStandardError=true};
            using(var p=Process.Start(info)){
                var text=p.StandardOutput.ReadToEndAsync();
                var err=p.StandardError.ReadToEndAsync();
                if(!p.WaitForExit(8000)){p.Kill();return false;}
                string tool=Path.GetFileNameWithoutExtension(exe);
                if(p.ExitCode!=0 || !text.Result.StartsWith(tool+" version "))return false;
                string[] ver=text.Result.Split(' ')[2].TrimStart('n').Split('.');
                int major;
                if(Int32.TryParse(ver[0],out major) && (major<7 || (major==7 && (ver.Length<2 || ver[1].StartsWith("0")))))return false;
                return tool!="ffmpeg"||text.Result.Contains("--enable-libx264");
            }
        }catch{return false;}
    }
    static bool Media() {
        return MediaFiles.Take(2).All(file=>Compatible(Paths().Select(x=>Path.Combine(x,file)).FirstOrDefault(File.Exists)));
    }
    static bool Confirm(string message){
        return MessageBox.Show(message,Name,MessageBoxButtons.YesNo,MessageBoxIcon.Question)==DialogResult.Yes;
    }
    static void Winget(string id) {
        string winget=Path.Combine(Local,@"Microsoft\WindowsApps\winget.exe");
        if(!File.Exists(winget))throw new Exception("Windows App Installer was not found. Install "+id+" separately using the link in Readme.txt, then retry.");
        var info=new ProcessStartInfo(winget,"install --exact --id "+id+" --source winget --scope user");
        info.UseShellExecute=true;
        using(var p=Process.Start(info)){
            p.WaitForExit();
            if(p.ExitCode!=0)throw new Exception("Windows Package Manager could not install "+id+". Install it separately and retry. See Readme.txt.");
        }
    }
    static void RequireFolder(string path) {
        if(!Directory.Exists(path))Directory.CreateDirectory(path);
        if((File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0)throw new Exception("Choose a regular folder for Edits. A link or junction was found at "+path);
    }
    static void CheckFile(string file) {
        if(Directory.Exists(file) || (File.Exists(file) && (File.GetAttributes(file)&FileAttributes.ReparsePoint)!=0))
            throw new Exception("Unexpected link or folder at "+file);
    }
    static string Hash(Stream data) {
        using(var sha=SHA256.Create())return BitConverter.ToString(sha.ComputeHash(data)).Replace("-","");
    }
    static void DownloadMedia(string dest, Action<string> progress) {
        RequireFolder(Workspace());
        RequireFolder(Path.Combine(Workspace(),"Runtime"));
        string localZip=Path.Combine(Self,MediaZip);
        string tmp=Path.Combine(Path.GetTempPath(),"HeyNerd-"+Guid.NewGuid().ToString("N")+".zip");
        bool useLocal=File.Exists(localZip);
        try {
            if(!useLocal) {
                progress("Downloading FFmpeg and FFprobe from Gyan · 114 MB");
                ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
                using(var client=new WebClient()) {
                    client.Headers[HttpRequestHeader.UserAgent]="HeyNerdEdits/"+Version;
                    long last=-1;
                    client.DownloadProgressChanged+=delegate(object sender,DownloadProgressChangedEventArgs e) {
                        long mb=e.BytesReceived/1000000;
                        if(mb!=last)progress("Downloading the video engine from Gyan · "+mb+" MB received");
                        last=mb;
                    };
                    client.DownloadFileTaskAsync(new Uri("https://www.gyan.dev/ffmpeg/builds/packages/"+MediaZip),tmp).GetAwaiter().GetResult();
                }
            }
            progress("Verifying the video engine…");
            InstallMedia(useLocal?localZip:tmp,dest);
        } finally { if(File.Exists(tmp)) File.Delete(tmp); }
    }
    static void InstallMedia(string archive, string dest) {
        string parent=Path.GetDirectoryName(dest);
        RequireFolder(parent);
        string stage=Path.Combine(parent,"Prepare-"+Guid.NewGuid().ToString("N"));
        RequireFolder(stage);
        try {
            using(var file=File.OpenRead(archive)) {
                if(Hash(file)!=MediaHash)throw new Exception("The video engine archive did not match the published SHA-256. Nothing was installed. See Readme.txt for a manual alternative.");
                file.Position=0;
                using(var zip=new ZipArchive(file,ZipArchiveMode.Read)) {
                    foreach(var name in MediaFiles) {
                        var entry=zip.GetEntry("ffmpeg-9.1-essentials_build/"+(name.EndsWith(".exe")?"bin/":"")+name);
                        if(entry==null)throw new Exception("Missing "+name+" in the video engine archive.");
                        entry.ExtractToFile(Path.Combine(stage,name));
                    }
                }
            }
            if(!MediaFiles.Take(2).All(n=>Compatible(Path.Combine(stage,n))))throw new Exception("The downloaded video engine could not start on this PC.");
            if(!Directory.Exists(dest)){Directory.Move(stage,dest);return;}
            RequireFolder(dest);
            // Don't replace user-supplied files. Move an incompatible engine aside manually.
            if(Directory.EnumerateFileSystemEntries(dest).Any())throw new Exception("The existing tools at "+dest+" were left untouched. Check both programs or move them aside and retry.");
            foreach(var f in MediaFiles)File.Move(Path.Combine(stage,f),Path.Combine(dest,f));
        } finally {
            if(Directory.Exists(stage)){
                foreach(var f in MediaFiles)File.Delete(Path.Combine(stage,f));
                Directory.Delete(stage);
            }
        }
    }
    static string FindPython() {
        foreach(var root in new[]{Path.Combine(Local,"Programs","Python"),Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles)}){
            foreach(var v in new[]{"Python312","Python313"}) {
                string exe=Path.Combine(root,v,"python.exe");
                if(File.Exists(exe)) return exe;
            }
        }
        foreach(var hive in new[]{@"HKEY_CURRENT_USER\Software\Python\PythonCore\",@"HKEY_LOCAL_MACHINE\SOFTWARE\Python\PythonCore\"}) {
            foreach(var v in new[]{"3.12","3.13"}) {
                string exe=Registry.GetValue(hive+v+@"\InstallPath","ExecutablePath","") as string;
                if(File.Exists(exe))return exe;
            }
        }
        return null;
    }
    static void Extras(string folder) {
        string py=FindPython();
        if(py==null){Winget("Python.Python.3.12");py=FindPython();}
        if(py==null)throw new Exception("Install 64-bit Python 3.12 or 3.13 and try the optional features again.");
        var args="-I -B "+Quote(Path.Combine(folder,"OptionalFeatures.py"))+" "+Quote(Workspace());
        using(var p=Process.Start(new ProcessStartInfo(py,args){UseShellExecute=false,WorkingDirectory=folder})) {
            p.WaitForExit();
            if(p.ExitCode!=0)throw new Exception("Optional tools could not finish. Check the download or Python error and retry from Settings. Basic editing is still available.");
        }
    }
    static void LinkTo(string path, string target) {
        dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        dynamic l=shell.CreateShortcut(path);
        if(File.Exists(path)&&!String.Equals(l.TargetPath,target,StringComparison.OrdinalIgnoreCase))
            throw new Exception("Another shortcut already uses "+path+". Rename it or disable the desktop shortcut and retry.");
        l.TargetPath=target;l.WorkingDirectory=Path.GetDirectoryName(target);l.IconLocation=target+",0";l.Save();
    }
    static bool Owned(string dir){
        string marker=Path.Combine(dir,"installed.flag");
        CheckFile(marker);
        return File.Exists(marker) && File.ReadAllText(marker).Trim()==Marker;
    }
    static void RemoveFiles(string dir){
        if(!Directory.Exists(dir))return;
        RequireFolder(dir);
        if(!Owned(dir))throw new Exception("This folder does not contain a recognized Edits installation. No files were removed.");
        string samples=Path.Combine(dir,"examples");
        if(Directory.Exists(samples))RequireFolder(samples);
        foreach(string name in Files){
            string file=Path.Combine(dir,name);
            CheckFile(file);
            if(File.Exists(file)){
                // Check the whole list before removing anything if a file is in use.
                using(File.Open(file,FileMode.Open,FileAccess.Read,FileShare.None)){}
            }
        }
        foreach(string rel in Files.Where(x=>x!="installed.flag")){
            string file=Path.Combine(dir,rel);
            if(File.Exists(file))File.Delete(file);
        }
        File.Delete(Path.Combine(dir,"installed.flag"));
        foreach(string folder in new[]{samples,dir})
            if(Directory.Exists(folder)&&!Directory.EnumerateFileSystemEntries(folder).Any())Directory.Delete(folder);
    }
    static void RemoveShortcut(string path,string target){
        if(!File.Exists(path))return;
        dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        dynamic shortcut=shell.CreateShortcut(path);
        if(String.Equals(shortcut.TargetPath,target,StringComparison.OrdinalIgnoreCase))File.Delete(path);
    }
#if SETUP
    static void Extract(string destination) {
        RequireFolder(destination);
        RequireFolder(Path.Combine(destination,"examples"));
        using(var stream=Assembly.GetExecutingAssembly().GetManifestResourceStream("payload"))
        using(var zip=new ZipArchive(stream,ZipArchiveMode.Read)){
            var remaining=new HashSet<string>(Files);
            foreach(var e in zip.Entries) {
                string rel=e.FullName.Replace('/','\\');
                if(!remaining.Remove(rel))throw new Exception("Unrecognized or duplicate file in the package.");
                e.ExtractToFile(Path.Combine(destination,rel));
            }
            if(remaining.Count!=0||!Owned(destination))throw new Exception("The package is incomplete.");
        }
    }
    static void InstallFiles(string destination) {
        RequireFolder(destination);
        if(Directory.EnumerateFileSystemEntries(destination).Any()&&!Owned(destination))
            throw new Exception("A different folder already exists at "+destination+". Your files have been left in place.");
        string stage=Path.Combine(Path.GetDirectoryName(destination),"Edits-stage-"+Guid.NewGuid().ToString("N"));
        var replaced=new List<string>();
        bool keepBackups=false;
        try {
            Extract(stage);
            RequireFolder(Path.Combine(destination,"examples"));
            foreach(string name in Files)CheckFile(Path.Combine(destination,name));
            foreach(string name in Files) {
                string src=Path.Combine(stage,name), dest=Path.Combine(destination,name);
                if(File.Exists(dest))File.Replace(src,dest,src+".old");
                else File.Move(src,dest);
                replaced.Add(name);
            }
        } catch(Exception failure) {
            // Restore original files if an open copy prevented the update.
            foreach(string name in replaced.AsEnumerable().Reverse()) {
                string backup=Path.Combine(stage,name)+".old", dest=Path.Combine(destination,name);
                try {
                    if(File.Exists(backup)) File.Replace(backup,dest,null);
                    else File.Delete(dest);
                } catch { keepBackups=true; }
            }
            if(keepBackups)throw new Exception("Update interrupted. Recovery files are in "+stage+".\n"+failure.Message,failure);
            throw;
        } finally {
            // All stage paths come from the package allowlist, never from user media.
            if(!keepBackups&&Directory.Exists(stage)){
                foreach(string name in Files) {
                    var file=Path.Combine(stage,name);
                    if(File.Exists(file))File.Delete(file);
                    if(File.Exists(file+".old"))File.Delete(file+".old");
                }
                string examples=Path.Combine(stage,"examples");
                if(Directory.Exists(examples))Directory.Delete(examples);
                Directory.Delete(stage);
            }
        }
    }
    static void Install(bool desktop) {
        InstallFiles(InstallDir);
        using(var k=Registry.CurrentUser.CreateSubKey(Key)) {
            k.SetValue("DisplayName",Name);k.SetValue("DisplayVersion",Version);k.SetValue("Publisher","HeyNerd");
            k.SetValue("DisplayIcon",Path.Combine(InstallDir,Editor));
            k.SetValue("InstallLocation",InstallDir);
            k.SetValue("NoModify",1,RegistryValueKind.DWord);k.SetValue("NoRepair",1,RegistryValueKind.DWord);
            k.SetValue("UninstallString",Quote(Path.Combine(InstallDir,Helper))+" --uninstall");
        }
        LinkTo(Link,Path.Combine(InstallDir,Editor));
        if(desktop)LinkTo(Desktop,Path.Combine(InstallDir,Editor));
    }
    // Verify the real installer payload and upgrade path in an isolated folder.
    // No registry changes or actual desktop entries are made in this mode.
    static int Verify() {
        string root=Path.Combine(Self,"Verified-"+Guid.NewGuid().ToString("N"));
        string dest=Path.Combine(root,"HeyNerdEdits");
        InstallFiles(dest);
        string guard=Path.Combine(dest,"Keep this file.txt");
        File.WriteAllText(guard,"sentinel");
        // Lock a late entry so a partially applied update must roll back.
        string readme=Path.Combine(dest,"Readme.txt");
        File.WriteAllText(readme,"previous version");
        using(File.Open(Path.Combine(dest,Files.Last()),FileMode.Open,FileAccess.Read,FileShare.None)){
            try { InstallFiles(dest);return 3; } catch(IOException){}
            if(File.ReadAllText(readme)!="previous version"||!Owned(dest))return 4;
            try { RemoveFiles(dest);return 5; } catch(IOException){}
            if(!Files.All(x=>File.Exists(Path.Combine(dest,x))))return 6;
        }
        InstallFiles(dest);
        if(!Files.All(x=>File.Exists(Path.Combine(dest,x)))||File.ReadAllText(guard)!="sentinel"||File.ReadAllText(readme)=="previous version")return 2;
        string link=Path.Combine(root,Name+".lnk"),editor=Path.Combine(dest,Editor);
        LinkTo(link,editor);
        RemoveShortcut(link,Path.Combine(root,"Other.exe"));
        if(!File.Exists(link))return 7;
        RemoveShortcut(link,editor);
        RemoveFiles(dest);
        if(File.Exists(link)||Files.Any(x=>File.Exists(Path.Combine(dest,x)))||File.ReadAllText(guard)!="sentinel")return 8;
        try { InstallFiles(dest);return 9; } catch(Exception){if(File.ReadAllText(guard)!="sentinel")return 10;}
        File.Delete(guard);
        InstallFiles(dest);
        LinkTo(link,editor);
        return 0;
    }
#else
    static void Remove() {
        if(!Owned(InstallDir))return;
        if(!Confirm("Remove Hey Nerd Edits from this Windows account?\n\nProjects, media, preferences and downloaded tools remain in your workspace."))return;
        RemoveFiles(InstallDir);
        foreach(var path in new[]{Link,Desktop})RemoveShortcut(path,Path.Combine(InstallDir,Editor));
        Registry.CurrentUser.DeleteSubKey(Key,false);
        MessageBox.Show("Hey Nerd Edits was removed. Your workspace is still in "+Path.Combine(Local,"HeyNerdEdits","Workspace"),Name);
    }
#endif
    static Form BuildForm() {
        bool needMedia=!Media(), needWeb=!WebView();
        bool busy=false;
        string folder=Installer?InstallDir:Self;
        var form=new Form{
            Text=Name+(Installer?"  ·  Setup":"  ·  Tools"), StartPosition=FormStartPosition.CenterScreen,
            ClientSize=new Size(568,482), BackColor=Color.FromArgb(246,243,233),
            Font=new Font("Segoe UI",10),AutoScaleDimensions=new SizeF(96F,96F),AutoScaleMode=AutoScaleMode.Dpi,
            FormBorderStyle=FormBorderStyle.FixedDialog,MaximizeBox=false,Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath)};
        var evergreen=Color.FromArgb(20,57,51);
        form.Controls.Add(new Label{Text=Name,Font=new Font("Georgia",25),ForeColor=evergreen,Location=new Point(25,20),Size=new Size(510,53)});
        form.Controls.Add(new Label{Text=(Installer?"Install for this account":"Check your editing tools")+"    /    Windows x64    /    "+Version,Location=new Point(30,80),Size=new Size(516,26)});
        form.Controls.Add(new Label{Text=folder,AutoEllipsis=true,Font=new Font("Segoe UI",9),Location=new Point(30,108),Size=new Size(510,26)});
        var web=new CheckBox{Text=needWeb?"Install WebView2 Runtime using Windows Package Manager":"Microsoft WebView2 is ready",Enabled=needWeb,Checked=true,Location=new Point(32,147),Size=new Size(514,27)};
        var media=new CheckBox{Text=needMedia?"Get FFmpeg and FFprobe from Gyan (114 MB, GPLv3)":"FFmpeg and FFprobe are ready",Checked=true,Enabled=needMedia,Location=new Point(32,180),Size=new Size(514,27)};
        if(needMedia && File.Exists(Path.Combine(Self,MediaZip)))media.Text="Use the FFmpeg archive next to Setup (GPLv3)";
        var shortcut=new CheckBox{Text="Create a desktop shortcut",Checked=true,Visible=Installer,Location=new Point(32,246),Size=new Size(510,27)};
        var extras=new CheckBox{Text="Optional speech, Face fit, vision and PDF tools",Checked=false,Location=new Point(32,213),Size=new Size(510,27)};
        var status=new Label{Text="Missing tools need internet. Optional tools use Python, PyPI and model downloads. Python 3.12 will be installed for this user if needed. Your media stays on this computer.",Location=new Point(30,292),Size=new Size(510,94)};
        var cancel=new Button{Text="Cancel",Location=new Point(272,409),Size=new Size(100,43),FlatStyle=FlatStyle.Flat};
        var action=new Button{Text=Installer?"Install":"Continue",BackColor=Color.FromArgb(166,62,32),ForeColor=Color.White,Location=new Point(383,409),Size=new Size(155,43),FlatStyle=FlatStyle.Flat};
        var guide=new Button{Text="Read guide",Location=new Point(31,409),Size=new Size(118,43),FlatStyle=FlatStyle.Flat,ForeColor=evergreen};
        form.Controls.AddRange(new Control[]{web,media,shortcut,extras,status,cancel,action,guide});
        form.CancelButton=cancel;
        form.AcceptButton=action;
        cancel.Click+=delegate{form.Close();};
        guide.Click+=delegate{
            string body;
#if SETUP
            using(var stream=Assembly.GetExecutingAssembly().GetManifestResourceStream("payload"))
            using(var zip=new ZipArchive(stream,ZipArchiveMode.Read))
            using(var reader=new StreamReader(zip.GetEntry("Readme.txt").Open()))body=reader.ReadToEnd();
#else
            string file=Path.Combine(Self,"Readme.txt");
            body=File.Exists(file)?File.ReadAllText(file):"Extract the complete ZIP before launching tools.";
#endif
            using(var view=new Form{Text=Name+"  ·  Guide",Size=new Size(735,580),StartPosition=FormStartPosition.CenterParent}){
                view.Controls.Add(new TextBox{ReadOnly=true,Multiline=true,ScrollBars=ScrollBars.Vertical,Dock=DockStyle.Fill,Text=body.Replace("\r\n","\n").Replace("\n","\r\n"),Font=new Font("Segoe UI",11),SelectionLength=0});
                view.ShowDialog(form);
            }
        };
        action.Click+=async delegate {
            bool downloadWeb=web.Checked&&needWeb,downloadMedia=media.Checked&&needMedia,optional=extras.Checked,link=shortcut.Checked;
            busy=true;
            action.Enabled=cancel.Enabled=web.Enabled=media.Enabled=extras.Enabled=shortcut.Enabled=false;
            var progress=new Progress<string>(s=>status.Text=s);
            Action<string> report=s=>((IProgress<string>)progress).Report(s);
            try{
                status.Text="Preparing your tools…";
                await Task.Run(delegate{
                    if(downloadWeb&&!WebView()){report("Installing Microsoft WebView2…");Winget("Microsoft.EdgeWebView2Runtime");}
                    if(downloadMedia&&!Media())DownloadMedia(MediaDir(),report);
                });
#if SETUP
                status.Text="Installing Hey Nerd Edits…";
                Install(link);
#endif
                if(optional)await Task.Run(delegate{report("Setting up the optional tools. You can follow the downloads in the setup window.");Extras(folder);});
                if(!WebView()||!Media()) {
                    MessageBox.Show((Installer?"Edits is installed. ":"")+"Run SetupTools.exe when you are ready to complete the missing components. See Readme.txt in\n"+folder,Name);
                } else if(Confirm((Installer?"Installed. ":"Ready. ")+"Open Hey Nerd Edits?")){
                    Process.Start(new ProcessStartInfo(Path.Combine(folder,Editor)){WorkingDirectory=folder});
                }
                busy=false;
                form.Close();
            } catch(Exception ex){
                busy=false;
                MessageBox.Show(ex.Message,Name,MessageBoxButtons.OK,MessageBoxIcon.Warning);
                status.Text="Retry, use the guide for manual steps, or uncheck optional downloads. Close any open copy of Edits before updating.";
                web.Enabled=needWeb;media.Enabled=needMedia;extras.Enabled=shortcut.Enabled=action.Enabled=cancel.Enabled=true;
            }
        };
        form.FormClosing+=delegate(object sender,FormClosingEventArgs e){if(busy&&e.CloseReason==CloseReason.UserClosing)e.Cancel=true;};
        return form;
    }
    [STAThread]
    static int Main(string[] args) {
        Application.EnableVisualStyles();
        try{
#if SETUP
            if(args.Length==1&&args[0]=="--verify-package")return Verify();
#else
            if(args.Length==1&&args[0]=="--uninstall"&&String.Equals(Self,InstallDir,StringComparison.OrdinalIgnoreCase)){
                var temp=Path.Combine(Path.GetTempPath(),"HeyNerd-remove-"+Guid.NewGuid().ToString("N")+".exe");
                File.Copy(Application.ExecutablePath,temp,false);
                Process.Start(temp,"--confirm-removal");
                return 0;
            }
            if(args.Length==1&&args[0]=="--confirm-removal"){Thread.Sleep(700);Remove();return 0;}
            if(args.Length==1&&args[0]=="--check")return (WebView()?0:1)+(Media()?0:2);
            if(args.Length==1&&args[0]=="--prepare-local-media"&&File.Exists(Path.Combine(Self,"portable.flag"))){
                InstallMedia(Path.Combine(Self,MediaZip),MediaDir());
                return Media()?0:2;
            }
#endif
            if(args.Length==1&&args[0]=="--preview"){
                using(var form=BuildForm()){
                    form.ShowInTaskbar=false;
                    form.StartPosition=FormStartPosition.Manual;
                    form.Location=new Point(-30000,-30000);
                    form.Show();form.Update();
                    using(var bitmap=new Bitmap(form.Width,form.Height)){
                        form.DrawToBitmap(bitmap,new Rectangle(Point.Empty,bitmap.Size));
                        bitmap.Save(Path.Combine(Self,Installer?"Setup-preview.png":"Tools-preview.png"),System.Drawing.Imaging.ImageFormat.Png);
                    }
                    form.Close();
                }
                return 0;
            }
            if(args.Length!=0)return 64;
            Application.Run(BuildForm());return 0;
        }catch(Exception ex){
            if(args.Length==0||args[0]=="--confirm-removal")MessageBox.Show(ex.Message,Name);
            else Console.Error.WriteLine(ex.Message);
            return 1;
        }
    }
}
