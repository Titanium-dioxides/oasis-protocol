#include "OasisSpatialComponent.h"
#include "OasisMath.h"
#include "HttpModule.h"
#include "Interfaces/IHttpRequest.h"
#include "Interfaces/IHttpResponse.h"
#include "Dom/JsonObject.h"
#include "Serialization/JsonSerializer.h"

namespace OasisWire
{
    using Object = TSharedPtr<FJsonObject>;
    using List = TArray<TSharedPtr<FJsonValue>>;
    constexpr auto Unified = TEXT("oasis-unified/2.0.0");
    constexpr auto Sdk = TEXT("oasis-engine-view/1.7.0");
    constexpr auto Version = TEXT("oasis-spatial/1.6.1");

    FString Str(const Object& Obj, const TCHAR* Name)
    {
        FString Value;
        if (Obj) Obj->TryGetStringField(Name, Value);
        return Value;
    }
    bool Point(const Object& Obj, FVector& Out)
    {
        double X, Z;
        if (!Obj || !Obj->TryGetNumberField(TEXT("x"), X) || !Obj->TryGetNumberField(TEXT("z"), Z)) return false;
        auto P = OasisMath::Position(X, 0, Z);
        Out = FVector(P.X, P.Y, P.Z);
        return true;
    }
    bool Pose(const Object& Obj, FOasisPose& Out)
    {
        double Yaw;
        if (!Point(Obj, Out.Position) || !Obj->TryGetNumberField(TEXT("yaw"), Yaw)) return false;
        const Object* State;
        double Height = 0, Depth = 0, Low = 0;
        Obj->TryGetNumberField(TEXT("depth"), Depth);
        if (Obj->TryGetObjectField(TEXT("motion"), State))
        {
            (*State)->TryGetNumberField(TEXT("y"), Height);
            (*State)->TryGetNumberField(TEXT("low"), Low);
            (*State)->TryGetBoolField(TEXT("air"), Out.bAirborne);
        }
        Out.CrouchAmount = float(Low);
        Out.Position.Z = (Height - Depth)*100.;
        Out.Id = Str(Obj, TEXT("id"));
        Out.DisplayName = Str(Obj,TEXT("name"));
        Out.Tint = Str(Obj,TEXT("tint"));
        Out.YawDegrees = float(-FMath::RadiansToDegrees(Yaw));
        return true;
    }
    bool Size(const Object& Obj, double Height, FVector& Out)
    {
        double W, D;
        if (!Obj->TryGetNumberField(TEXT("w"), W) || !Obj->TryGetNumberField(TEXT("d"), D)) return false;
        Out = FVector(D, W, Height)*100.;
        return W > 0 && D > 0 && Height > 0;
    }
    bool Region(const Object& Obj, FOasisRegion& Out)
    {
        const List *Blocks, *Doors;
        double H;
        Out.Key = Str(Obj, TEXT("key"));
        if (Out.Key.IsEmpty() || !Point(Obj, Out.Origin) || !Obj->TryGetNumberField(TEXT("h"), H)
            || !Size(Obj, H, Out.Size) || !Obj->TryGetBoolField(TEXT("bounded"), Out.bBounded)
            || !Obj->TryGetArrayField(TEXT("blocks"), Blocks) || !Obj->TryGetArrayField(TEXT("doors"), Doors)) return false;
        for (const auto& Item : *Blocks)
        {
            auto B = Item->AsObject();
            auto& Block = Out.Blocks.AddDefaulted_GetRef();
            Block.Kind = Str(B, TEXT("type"));
            double BaseY = 0, Height = Block.Kind == TEXT("bench") ? .48 : H;
            if (!B) return false;
            B->TryGetNumberField(TEXT("base"), BaseY);
            B->TryGetNumberField(TEXT("h"), Height);
            if (!Point(B, Block.Center) || !Size(B, Height, Block.Size)) return false;
            Block.Center.Z = BaseY*100. + Block.Size.Z*.5;
        }
        for (const auto& Item : *Doors)
        {
            auto D = Item->AsObject();
            auto& Door = Out.Doors.AddDefaulted_GetRef();
            Door.Id = Str(D, TEXT("id"));
            Door.Title = Str(D, TEXT("title"));
            Door.Label = Str(D, TEXT("label"));
            if (Door.Id.IsEmpty() || !Point(D, Door.Position)) return false;
        }
        return true;
    }
}

UOasisSpatialComponent::UOasisSpatialComponent()
{
    PrimaryComponentTick.bCanEverTick = true;
    PrimaryComponentTick.TickInterval = .1f;
}
void UOasisSpatialComponent::Connect(FString Server, int32 StartLevel)
{
    Server.RemoveFromEnd(TEXT("/"));
    FString Authority = Server;
    const bool bHttp = Authority.RemoveFromStart(TEXT("https://")) || Authority.RemoveFromStart(TEXT("http://"));
    if (!bHttp || Authority.IsEmpty() || Authority.Contains(TEXT("/")) || Authority.Contains(TEXT("@"))
        || Authority.Contains(TEXT("?")) || Authority.Contains(TEXT("#")) || StartLevel < 0 || StartLevel > (bUnified ? 65535 : 1))
    {
        OnError.Broadcast(TEXT("INVALID_SERVER_OR_LEVEL"));
        return;
    }
    Disconnect();
    Base = Server;
    Entrance = StartLevel;
    Send(TEXT("enter"));
}
void UOasisSpatialComponent::SetMotion(FVector WorldDirection, FVector ViewForward)
{
    WorldDirection.Z = 0;
    Motion = WorldDirection.GetClampedToMaxSize(1.);
    if (!ViewForward.IsNearlyZero() && ViewForward.SizeSquared2D() > 1.e-8)
        Facing = OasisMath::Yaw(ViewForward.X, ViewForward.Y);
}
void UOasisSpatialComponent::SetActions(bool bCrouch, bool bSprint, bool bJumpPressed, bool bDive, float PitchDegrees)
{
    bLow = bCrouch;
    bFast = bSprint;
    bJump |= bJumpPressed;
    bUnder = bDive;
    Pitch = FMath::DegreesToRadians(FMath::Clamp(PitchDegrees, -89.f, 89.f));
}
void UOasisSpatialComponent::UseDoor()
{
    if (!NearDoor.IsEmpty()) { Queued = TEXT("use"); Door = NearDoor; }
}
void UOasisSpatialComponent::Assist()
{
    if (!bUnified && !Session.IsEmpty()) Queued = TEXT("assist");
}
void UOasisSpatialComponent::ResetState()
{
    Capabilities.Reset(); bLow = bFast = bJump = bUnder = false; Pitch = 0;
    Session.Reset(); FrameId.Reset(); SceneId.Reset(); Queued.Reset(); Door.Reset();
    NearDoor.Reset(); Hint.Reset(); CreatorRoute.Reset(); Peers.Reset(); Regions.Reset();
    NativeWorldId.Reset(); NativeEngine.Reset(); GuideLine.Reset(); WorldEvent.Reset();
    bPortalOpen=false; NativeOrigin=GuidePosition=FVector::ZeroVector;
    WorldId.Reset(); WorldTitle.Reset(); InstanceId.Reset(); TravellerId.Reset(); PortableAssets.Reset();
    CurrentLevel = -1; Motion = FVector::ZeroVector; Facing = 0;
    Sequence = 0; PlayerPose = FOasisPose();
}
void UOasisSpatialComponent::Disconnect()
{
    ++Generation;
    if (!Session.IsEmpty()) Send(TEXT("leave"));
    ResetState();
    Base.Reset(); bBusy = false; Delay = 0;
}
void UOasisSpatialComponent::EndPlay(const EEndPlayReason::Type Reason)
{
    Disconnect();
    Super::EndPlay(Reason);
}
void UOasisSpatialComponent::TickComponent(float Delta, ELevelTick TickType, FActorComponentTickFunction* Tick)
{
    Super::TickComponent(Delta, TickType, Tick);
    if (Base.IsEmpty() || bBusy) return;
    Delay -= Delta;
    if (Delay > 0) return;
    if (Session.IsEmpty()) Send(TEXT("enter"));
    else Send(Queued.IsEmpty() ? FString(TEXT("step")) : Queued);
}
void UOasisSpatialComponent::Send(const FString& Operation)
{
    auto Body = MakeShared<FJsonObject>();
    Body->SetStringField(TEXT("version"), bUnified ? OasisWire::Unified : OasisWire::Version);
    if (!bUnified)
    {
        Body->SetStringField(TEXT("sdk"), OasisWire::Sdk);
        Body->SetStringField(TEXT("engine"), TEXT("unreal"));
    }
    Body->SetStringField(TEXT("op"), Operation);
    if (Operation == TEXT("enter")) Body->SetNumberField(TEXT("level"), Entrance);
    else
    {
        Body->SetStringField(TEXT("session"), Session);
        if (Operation != TEXT("leave"))
        {
            auto Axis = OasisMath::Input(Motion.X, Motion.Y);
            Body->SetStringField(TEXT("frame"), FrameId);
            Body->SetStringField(TEXT("known"), SceneId);
            Body->SetNumberField(TEXT("seq"), double(++Sequence));
            if (Operation == TEXT("use")) Body->SetStringField(TEXT("door"), Door);
            auto Actions = bUnified ? MakeShared<FJsonObject>() : Body;
            Actions->SetNumberField(TEXT("x"), Axis.X);
            Actions->SetNumberField(TEXT("z"), Axis.Z);
            Actions->SetNumberField(TEXT("yaw"), Facing);
            if (bUnified)
            {
                Actions->SetNumberField(TEXT("pitch"), Pitch);
                if (Capabilities.Contains(TEXT("action.jump"))) Actions->SetBoolField(TEXT("jump"), bJump);
                if (Capabilities.Contains(TEXT("action.sprint"))) Actions->SetBoolField(TEXT("sprint"), bFast);
                if (Capabilities.Contains(TEXT("action.crouch"))) Actions->SetBoolField(TEXT("crouch"), bLow);
                if (Capabilities.Contains(TEXT("action.dive"))) Actions->SetBoolField(TEXT("dive"), bUnder);
                Body->SetObjectField(TEXT("actions"), Actions);
                bJump = false;
            }
        }
    }
    FString Text;
    FJsonSerializer::Serialize(Body, TJsonWriterFactory<>::Create(&Text));
    auto Req = FHttpModule::Get().CreateRequest();
    Req->SetURL(Base + (bUnified ? TEXT("/v2/spatial") : TEXT("/spatial")));
    Req->SetVerb(TEXT("POST"));
    Req->SetTimeout(6.f);
    Req->SetHeader(TEXT("Content-Type"), TEXT("application/json"));
    Req->SetHeader(TEXT("Origin"), Base);
    Req->SetContentAsString(Text);
    if (Operation == TEXT("leave")) { Req->ProcessRequest(); return; }
    Queued.Reset(); Door.Reset();
    bBusy = true;
    Req->OnProcessRequestComplete().BindWeakLambda(this,
        [this, Stamp=Generation](FHttpRequestPtr, FHttpResponsePtr Res, bool bOk)
        {
            if (Generation != Stamp || !bBusy) return;
            if (bOk && Res) Receive(Res->GetResponseCode(), Res->GetContentAsString());
            else Receive(0, FString());
        });
    if (!Req->ProcessRequest() && bBusy) Receive(0, FString());
}
void UOasisSpatialComponent::Receive(int32 Code, const FString& Body)
{
    using namespace OasisWire;
    bBusy = false;
    Delay = 1.f;
    OasisWire::Object Root;
    if (!FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Body), Root) || !Root || Code != 200)
    {
        FString Reason = Str(Root,TEXT("error"));
        if (Reason == TEXT("SPACE_EXPIRED")) ResetState();
        OnError.Broadcast(Reason.IsEmpty() ? FString::Printf(TEXT("HTTP_%d"), Code) : Reason);
        return;
    }
    FString Scene = Str(Root,TEXT("sceneId")), Frame = Str(Root,TEXT("frame"));
    FString Ticket = Session.IsEmpty() ? Str(Root,TEXT("session")) : Session;
    const OasisWire::Object* Self;
    const OasisWire::List* Others;
    FOasisPose NewSelf;
    int32 Level;
    double Ack;
    const bool bValid = bUnified ? Str(Root,TEXT("version")) == OasisWire::Unified :
        Str(Root,TEXT("sdk")) == OasisWire::Sdk && Str(Root,TEXT("version")) == OasisWire::Version;
    if (!bValid
        || Scene.IsEmpty() || Frame.IsEmpty() || Ticket.IsEmpty()
        || !Root->TryGetNumberField(TEXT("seq"), Ack) || Ack > Sequence
        || !Root->TryGetNumberField(TEXT("level"), Level) || Level < 0 || (!bUnified && Level > 2)
        || !Root->TryGetObjectField(TEXT("self"), Self) || !Pose(*Self, NewSelf)
        || !Root->TryGetArrayField(TEXT("peers"), Others))
    {
        OnError.Broadcast(TEXT("INVALID_SNAPSHOT")); return;
    }
    TArray<FOasisPose> NewPeers;
    for (const auto& Item : *Others)
        if (!Pose(Item->AsObject(), NewPeers.AddDefaulted_GetRef())) { OnError.Broadcast(TEXT("INVALID_PEER")); return; }

    const OasisWire::Object* Native;
    NativeWorldId.Reset(); NativeEngine.Reset(); GuideLine.Reset(); WorldEvent.Reset();
    bPortalOpen=false; NativeOrigin=GuidePosition=FVector::ZeroVector;
    if (Root->TryGetObjectField(TEXT("native"), Native))
    {
        const OasisWire::Object *Origin, *Guide;
        double Elevation;
        if (!(*Native)->TryGetObjectField(TEXT("origin"), Origin) || !Point(*Origin,NativeOrigin)
            || !(*Origin)->TryGetNumberField(TEXT("y"),Elevation)
            || !(*Native)->TryGetObjectField(TEXT("guide"),Guide) || !Point(*Guide,GuidePosition)
            || !(*Native)->TryGetBoolField(TEXT("open"),bPortalOpen))
        { OnError.Broadcast(TEXT("INVALID_NATIVE_WORLD")); return; }
        NativeOrigin.Z = Elevation*100.;
        NativeWorldId = Str(*Native,TEXT("id"));
        NativeEngine = Str(*Native,TEXT("engine"));
        GuideLine = Str(*Guide,TEXT("line"));
        WorldEvent = Str(*Native,TEXT("event"));
    }
    const bool bChanged = Scene != SceneId;
    if (bChanged)
    {
        const OasisWire::List* Tiles;
        TArray<FOasisRegion> Next;
        TSet<FString> Keys;
        if (!Root->TryGetArrayField(TEXT("regions"), Tiles) || (bUnified ? (Tiles->Num()!=1 && Tiles->Num()!=9) : Tiles->Num() != (Level == 0 ? 9 : 1)))
        {
            OnError.Broadcast(TEXT("INVALID_WINDOW")); return;
        }
        for (const auto& Item : *Tiles)
        {
            auto& Tile = Next.AddDefaulted_GetRef();
            if (!Region(Item->AsObject(), Tile) || Keys.Contains(Tile.Key)) { OnError.Broadcast(TEXT("INVALID_REGION")); return; }
            Keys.Add(Tile.Key);
        }
        Capabilities.Reset();
        const OasisWire::Object* Settings;
        if (Root->TryGetObjectField(TEXT("settings"), Settings))
            (*Settings)->TryGetStringArrayField(TEXT("capabilities"), Capabilities);
        Regions = MoveTemp(Next);
    }
    if (FrameId != Frame)
    {
        bLow = bFast = bJump = bUnder = false; Pitch = 0;
        Motion = FVector::ZeroVector;
        Facing = -FMath::DegreesToRadians(NewSelf.YawDegrees);
        Door.Reset(); Queued.Reset();
    }
    Session = Ticket; FrameId = Frame; SceneId = Scene; CurrentLevel = Level;
    PlayerPose = NewSelf; Peers = MoveTemp(NewPeers);
    NearDoor = Str(Root,TEXT("near")); Hint = Str(Root,TEXT("hint"));
    WorldId = Str(Root,TEXT("world")); WorldTitle = Str(Root,TEXT("title"));
    InstanceId = Str(Root,TEXT("instance")); TravellerId = Str(Root,TEXT("traveller"));
    PortableAssets.Reset(); Root->TryGetStringArrayField(TEXT("assets"), PortableAssets);
    CreatorRoute = Str(Root,TEXT("href")); Delay = 0;
    const int64 Stamp = Generation;
    if (bChanged) OnRegionsChanged.Broadcast();
    if (Generation == Stamp) OnSnapshot.Broadcast();
}
