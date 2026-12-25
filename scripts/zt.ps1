param($op,$a,$b)
Add-Type @"
using System;using System.Runtime.InteropServices;
public class W{[DllImport("user32.dll",CharSet=CharSet.Unicode)]public static extern IntPtr FindWindow(string c,string n);
[DllImport("user32.dll")]public static extern int GetWindowLong(IntPtr h,int i);
[DllImport("user32.dll")]public static extern IntPtr GetWindow(IntPtr h,uint c);
[DllImport("user32.dll")]public static extern bool SetWindowPos(IntPtr h,IntPtr a,int x,int y,int w,int t,uint f);}
"@
function Resolve-Wnd($v){ if($v -eq 'tray'){[W]::FindWindow('Shell_TrayWnd',[NullString]::Value)}else{[IntPtr][int64]$v} }
$h=Resolve-Wnd $a
switch($op){
 'get'{ if($h -eq [IntPtr]::Zero){'NO WINDOW'}else{ if([W]::GetWindowLong($h,-20) -band 8){'TOPMOST'}else{'not-topmost'} } }
 'topmost'{ [W]::SetWindowPos($h,[IntPtr](-1),0,0,0,0,0x13) }
 'notopmost'{ [W]::SetWindowPos($h,[IntPtr](-2),0,0,0,0,0x13) }
 'above'{ $o=Resolve-Wnd $b;$p=$h;$r='PET COVERED'; while($p -ne [IntPtr]::Zero){ $p=[W]::GetWindow($p,2); if($p -eq $o){$r='pet on top'} }; $r }
}
