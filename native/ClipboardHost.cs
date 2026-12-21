using System;
using System.IO;
using System.Collections.Specialized;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using System.Threading;

class ClipboardHost {
 [STAThread] static void Main() {
  var input=Console.OpenStandardInput();
  var output=Console.OpenStandardOutput();
  var json=new JavaScriptSerializer();
  try {
   var reader=new BinaryReader(input);
   int len=reader.ReadInt32();
   if(len<1 || len>8192) return;
   var msg=json.Deserialize<System.Collections.Generic.Dictionary<string,string>>(System.Text.Encoding.UTF8.GetString(reader.ReadBytes(len)));
   string path=Path.GetFullPath(msg["path"]);
   if(!String.Equals(Path.GetExtension(path),".zip",StringComparison.OrdinalIgnoreCase)||!File.Exists(path)) throw new IOException();
   var files=new StringCollection(); files.Add(path);
   Clipboard.SetFileDropList(files);
   Reply(output,json.Serialize(new {ok=true}));
  } catch { try {Reply(output,"{\"ok\":false}");} catch {} }
 }
 static void Reply(Stream s,string value) {
  byte[] bytes=System.Text.Encoding.UTF8.GetBytes(value);
  byte[] size=BitConverter.GetBytes(bytes.Length);
  s.Write(size,0,4);s.Write(bytes,0,bytes.Length);s.Flush();
 }
}
