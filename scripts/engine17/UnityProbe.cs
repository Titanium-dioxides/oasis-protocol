using System.Net.Http.Json;
using System.Text.Json;
using Oasis;

var json = new JsonSerializerOptions {IncludeFields = true};
if(args.Length==2&&args[1]=="--unified"){
    using var http=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false}){BaseAddress=new Uri(args[0])};
    async Task<Reply> Post(Command c,Actions actions){
        var body=Unified.Encode(c,actions);
        using var content=new StringContent(JsonSerializer.Serialize(body,body.GetType(),json),System.Text.Encoding.UTF8);
        content.Headers.ContentType=new System.Net.Http.Headers.MediaTypeHeaderValue("application/json");
        using var res=await http.PostAsync("/v2/spatial",content);
        res.EnsureSuccessStatusCode();
        return await res.Content.ReadFromJsonAsync<Reply>(json);
    }
    var entry=await Post(new Command{op="enter",level=4},new Actions());
    try{
        if(!Protocol.Valid(entry,true)||!Protocol.ValidRegions(entry)||!entry.settings.capabilities.Contains("action.jump"))throw new Exception("Entry");
        var c=new Command{op="step",session=entry.session,frame=entry.frame,known=entry.sceneId,seq=1};
        var jump=await Post(c,new Actions{jump=true});
        if(!jump.self.motion.air)throw new Exception("Jump");
        await Task.Delay(180);
        c.seq++;
        var flight=await Post(c,new Actions());
        if(flight.self.motion.y<.1||flight.regions!=null)throw new Exception("Air");
        await Task.Delay(900);
        Console.WriteLine("OASIS_UNIFIED_CSHARP_OK peers="+flight.peers.Length);
    }finally{await Post(new Command{op="leave",session=entry.session},new Actions());}
    return;
}
if(args.Length > 0) {
    var host = new Uri(args[0]);
    using var http = new HttpClient(new HttpClientHandler {AllowAutoRedirect=false}) {BaseAddress=host};
    http.DefaultRequestHeaders.Add("Origin",host.GetLeftPart(UriPartial.Authority));
    async Task<Reply> Send(Command cmd) {
        using var data = new StringContent(JsonSerializer.Serialize(cmd,json),System.Text.Encoding.UTF8);
        data.Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue("application/json");
        using var res = await http.PostAsync("/spatial",data);
        res.EnsureSuccessStatusCode();
        return await res.Content.ReadFromJsonAsync<Reply>(json);
    }
    var start=await Send(new Command{op="enter"});
    try {
        if(!Protocol.Valid(start)||!Protocol.ValidRegions(start)||start.level!=0)throw new Exception("Enter");
        var cmd=new Command{op="step",frame=start.frame,session=start.session,known=start.sceneId,
            seq=1,z=Protocol.LocalZ(1),yaw=Protocol.Yaw(0,1)};
        var ack=await Send(cmd);
        if(!Protocol.Valid(ack)||ack.seq!=1||ack.regions!=null)throw new Exception("Ack");
        await Task.Delay(150);
        cmd.seq++; cmd.z=0;
        var move=await Send(cmd);
        if(!Protocol.Valid(move)||move.self.z>=start.self.z)throw new Exception("Move");
        cmd.seq++; cmd.op="assist";
        var hall=await Send(cmd);
        if(!Protocol.Valid(hall)||!Protocol.ValidRegions(hall)||hall.level!=1 ||
            !hall.regions[0].doors.Any(d=>d.id=="baths"))throw new Exception("Hall");
    } finally {
        if(!(await Send(new Command{op="leave",session=start.session})).left)throw new Exception("Leave");
    }
    Console.Error.WriteLine("OASIS_CSHARP_HOST_OK");
}
float[] Local(float x,float y,float z)=>new[]{x,y,Protocol.LocalZ(z)};
Console.WriteLine(JsonSerializer.Serialize(new {
    suite="oasis-conformance/1.7.0",basis="y-up-pos-z-m",profile="math",
    position=Local(2,1.6f,-3),forward=Local(0,0,-1),shift=Local(0,0,24),
    input=new{x=.6f,z=Protocol.LocalZ(.8f),yaw=Protocol.Yaw(-1,0)}
}));
