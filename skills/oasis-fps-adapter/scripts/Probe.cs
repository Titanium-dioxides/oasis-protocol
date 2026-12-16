using System;
using System.Text.Json;
using Oasis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis;
using System.IO;

if (args.Length==2 && args[0]=="--direct") {
    await NativeVisit.Run(args[1]);
    return;
}
if (args.Length == 1 && args[0] == "--replies") {
    var rows = JsonSerializer.Deserialize<Reply[]>(Console.OpenStandardInput(),
        new JsonSerializerOptions {IncludeFields=true});
    string scene=null;
    int scenes=0;
    foreach(var reply in rows) {
        if(!Protocol.Valid(reply,true)) throw new Exception("Bad native snapshot");
        if(reply.native!=null && (reply.native.guide==null || reply.native.origin==null ||
           reply.native.open!=(!string.IsNullOrEmpty(reply.native.@event)))) throw new Exception("Native event mismatch");
        if(scene!=reply.sceneId) {
            if(!Protocol.ValidRegions(reply) || reply.settings?.capabilities==null)
                throw new Exception("Missing native scene");
            scene=reply.sceneId;
            scenes++;
        }
    }
    if(scenes!=3) throw new Exception("Expected lobby, garden, lobby");
    Console.WriteLine(rows.Length);
    return;
}
// Syntax only for engine-bound scripts. The actual wire encoder compiles without Unity.
foreach (string path in args) {
    var tree = CSharpSyntaxTree.ParseText(File.ReadAllText(path), new CSharpParseOptions(
        LanguageVersion.CSharp9,preprocessorSymbols:new[] {"ENABLE_LEGACY_INPUT_MANAGER"}),path);
    foreach(var issue in tree.GetDiagnostics())
        if (issue.Severity==DiagnosticSeverity.Error) throw new Exception(issue.ToString());
}
object Packet(string op,float right=0,float forward=0,bool jump=false) {
    return Unified.Encode(new Command{op=op,level=0,frame="FRAME",session="SESSION",seq=1,
        door="DOOR",known="SCENE",x=right,z=Protocol.LocalZ(forward),yaw=Protocol.Yaw(right,forward==0&&right==0?1:forward)},
        new Actions{jump=jump});
}
Console.WriteLine(JsonSerializer.Serialize(new {
    enter=Packet("enter"), forward=Packet("step",0,1), right=Packet("step",1,0), left=Packet("step",-1,0),
    stop=Packet("step"), jump=Packet("step",0,0,true), use=Packet("use"), leave=Packet("leave")
},new JsonSerializerOptions{IncludeFields=true}));
