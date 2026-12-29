param([int]$AppPid, [string]$Title, [string]$File)
$ErrorActionPreference='Stop'
$root = (Resolve-Path "$PSScriptRoot\..\..\..").Path
$cache = "$root\Cache\Rendering\HeyNerdEdits"
$File = [IO.Path]::GetFullPath($File)
$program=(Get-Process -Id $AppPid).Path
$isPackage=$program.StartsWith("$root\Cache\Rendering\EditsPackaging\") -and $program.EndsWith('\Hey Nerd Edits.exe') -and
    ((Get-FileHash -LiteralPath $program).Hash -eq (Get-FileHash -LiteralPath "$root\Runtime\HeyNerdEdits\Hey Nerd Edits.exe").Hash)
if ($program -ne "$root\Runtime\HeyNerdEdits\Hey Nerd Edits.exe" -and !$isPackage) {throw 'Unexpected application'}
if ($Title -notin @('Add footage','Add supporting visuals','Open video or HeyNerd project','Open HeyNerd project','Save HeyNerd project','Export a new MP4')) {throw 'Unexpected dialog'}
if (!$File.StartsWith("$cache\qa-")) {throw 'Expected a test file in the run directory'}
if (($Title -match '^(Open|Add) ') -ne (Test-Path -LiteralPath $File)) {throw 'Unexpected file state'}

# Send only to the named Windows file dialog owned by this test process. No keystrokes or clipboard.
Add-Type @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public class EditorDialog {
    public static string Details = "";
    delegate bool Visit(IntPtr w, IntPtr p);
    [DllImport("user32")] static extern bool EnumWindows(Visit f, IntPtr p);
    [DllImport("user32")] static extern bool EnumChildWindows(IntPtr w, Visit f, IntPtr p);
    [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr w, out int id);
    [DllImport("user32", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr w, StringBuilder s, int n);
    [DllImport("user32", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr w, StringBuilder s, int n);
    [DllImport("user32")] static extern int GetDlgCtrlID(IntPtr w);
    [DllImport("user32")] static extern IntPtr GetParent(IntPtr w);
    [DllImport("user32")] static extern bool IsWindowVisible(IntPtr w);
    [DllImport("user32", CharSet=CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr w, uint m, int n, string s);
    [DllImport("user32", CharSet=CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr w, uint m, int n, StringBuilder s);
    [DllImport("user32")] static extern bool PostMessage(IntPtr w, uint m, int n, IntPtr p);
    public static bool Choose(int pid, string title, string file) {
        IntPtr dlg = IntPtr.Zero, edit = IntPtr.Zero, accept = IntPtr.Zero;
        StringBuilder s = new StringBuilder(1024);
        EnumWindows((w,p) => {
            int id;
            GetWindowThreadProcessId(w, out id);
            if (id != pid || !IsWindowVisible(w)) return true;
            GetWindowText(w, s, s.Capacity);
            if (s.ToString() != title) return true;
            GetClassName(w, s, s.Capacity);
            if (s.ToString() != "#32770") return true;
            dlg = w;
            return false;
        }, IntPtr.Zero);
        if (dlg == IntPtr.Zero) return false;
        Details = "Found dialog. Controls: ";
        EnumChildWindows(dlg, (w,p) => {
            if (!IsWindowVisible(w)) return true;
            GetClassName(w, s, s.Capacity);
            if (s.ToString()=="Edit" || s.ToString()=="ComboBox" || s.ToString()=="Button")
                Details += s.ToString() + ":" + GetDlgCtrlID(w) + " ";
            if (s.ToString()=="Edit" && (GetDlgCtrlID(w)==1001 || GetDlgCtrlID(w)==1148)) {
                IntPtr parent = GetParent(w);
                GetClassName(parent, s, s.Capacity);
                Details += "under " + s.ToString() + ":" + GetDlgCtrlID(parent) + " ";
                if (s.ToString()=="ComboBox") {
                    s.Clear();
                    SendMessage(w, 0x000D, s.Capacity, s);
                    Details += "(length " + s.Length + ") ";
                    if ((title.StartsWith("Open ") || title.StartsWith("Add ")) ? s.Length==0 : s.ToString().StartsWith("Last ride"))
                        edit=w;
                }
            }
            if (s.ToString()=="Button" && GetDlgCtrlID(w)==1) accept=w;
            return true;
        }, IntPtr.Zero);
        if (edit==IntPtr.Zero || accept==IntPtr.Zero) return false;
        SendMessage(edit, 0x000C, 0, ""); // WM_SETTEXT
        SendMessage(edit, 0x00C2, 1, file); // EM_REPLACESEL also notifies the shell's combo box
        SendMessage(edit, 0x000D, s.Capacity, s); // WM_GETTEXT
        if (s.ToString()!=file) throw new Exception("File name did not match");
        if (!(title.StartsWith("Open ") || title.StartsWith("Add "))) {
            SendMessage(GetParent(edit), 0x000D, s.Capacity, s);
            if (s.ToString()!=file) throw new Exception("Combo box did not update");
        }
        return PostMessage(accept, 0x00F5, 0, IntPtr.Zero); // BM_CLICK
    }
}
'@
$bound = [DateTime]::UtcNow.AddSeconds(8)
do {
    if ([EditorDialog]::Choose($AppPid, $Title, $File)) {return}
    Start-Sleep -Milliseconds 100
} while ([DateTime]::UtcNow -lt $bound)
throw "Missing Edits dialog or filename field: $Title. $([EditorDialog]::Details)"
