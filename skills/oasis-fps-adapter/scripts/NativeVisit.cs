using System;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;
using Oasis;

static class NativeVisit {
    public static async Task Run(string endpoint) {
        using var http=new HttpClient(new HttpClientHandler{UseProxy=false,AllowAutoRedirect=false}){
            BaseAddress=new Uri(endpoint), Timeout=TimeSpan.FromSeconds(4)
        };
        var json=new JsonSerializerOptions {IncludeFields=true};
        string session=null;
        Reply current=null;
        long seq=0;
        async Task<Reply> Send(string op,bool forward=false){
            var c=new Command{op=op,session=session,frame=current?.frame,known=current?.sceneId,door=current?.near,
                seq=++seq,z=Protocol.LocalZ(forward?1:0),yaw=Protocol.Yaw(0,1)};
            var packet=Unified.Encode(c,new Actions());
            using var data=new ByteArrayContent(JsonSerializer.SerializeToUtf8Bytes(packet,packet.GetType(),json));
            data.Headers.ContentType=new System.Net.Http.Headers.MediaTypeHeaderValue("application/json");
            using var res=await http.PostAsync("/v2/spatial",data);
            res.EnsureSuccessStatusCode();
            var next=JsonSerializer.Deserialize<Reply>(await res.Content.ReadAsByteArrayAsync(),json);
            if(op=="leave"){if(!next.left)throw new Exception("leave");return next;}
            if(!Protocol.Valid(next,true)||next.native?.guide==null)throw new Exception("invalid state");
            if(current?.frame!=next.frame&&!Protocol.ValidRegions(next))throw new Exception("no geometry");
            if(op=="enter")session=next.session;
            else if(next.seq!=seq)throw new Exception("out of order");
            current=next;
            return next;
        }
        async Task Wait(Func<Reply,bool> condition,bool walk=false){
            for(int i=0;i<180;i++){
                if(condition(current))return;
                await Task.Delay(60);
                await Send("step",walk);
            }
            throw new Exception("timeout in "+current.native.id);
        }
        await Send("enter");
        try {
            await Wait(s=>s.peers.Length==1);
            await Send("use");
            if(current.native.@event!="blue-light")throw new Exception("guide");
            await Wait(s=>s.near=="crypt",true);
            await Send("use");
            await Wait(s=>s.peers.Length==1&&s.native.@event=="amber-light");
            Console.WriteLine("CS_SAW_AMBER");
            await Wait(s=>s.near=="ramps",true);
            await Send("use");
            await Wait(s=>s.peers.Length==1&&s.native.@event=="blue-light");
            await Task.Delay(450);
        } finally {await Send("leave");}
        Console.WriteLine("CS_DIRECT_OK");
    }
}
