#include "OasisVisitComponent.h"
#include "OasisVisitInput.h"
#include "OasisSpatialComponent.h"
#include "Camera/CameraActor.h"
#include "Components/PointLightComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Engine/StaticMesh.h"
#include "Engine/Engine.h"
#include "Engine/World.h"
#include "GameFramework/Pawn.h"
#include "GameFramework/PlayerController.h"
#include "InputCoreTypes.h"


UOasisVisitComponent::UOasisVisitComponent()
{
    PrimaryComponentTick.bCanEverTick = true;
}

void UOasisVisitComponent::Toggle(){ Visit(Server); }
void UOasisVisitComponent::ToggleNative(){ Visit(NativeServer); }
void UOasisVisitComponent::Visit(const FString& Endpoint)
{
    if (Link) { ReturnHome(); return; }
    APawn* Pawn = Cast<APawn>(GetOwner());
    if (!Pawn || !Pawn->IsLocallyControlled()) return;
    Controller = Cast<APlayerController>(Pawn->GetController());
    if (!Controller.IsValid()) return;
    Link = NewObject<UOasisSpatialComponent>(Pawn);
    Link->bUnified = true;
    Link->OnSnapshot.AddDynamic(this, &UOasisVisitComponent::Receive);
    Link->OnError.AddDynamic(this, &UOasisVisitComponent::Failed);
    Link->RegisterComponent();
    Link->Connect(Endpoint, 0);
}

void UOasisVisitComponent::TickComponent(float Dt, ELevelTick Type, FActorComponentTickFunction* Fn)
{
    Super::TickComponent(Dt, Type, Fn);
    APawn* Pawn = Cast<APawn>(GetOwner());
    auto* PC = Pawn ? Cast<APlayerController>(Pawn->GetController()) : nullptr;
    if (bFailed || (Link && (!PC || Controller.Get()!=PC))) { ReturnHome(); return; }
    if (!PC || !PC->IsLocalController()) return;
    if (PC->WasInputKeyJustPressed(EKeys::F7)) { Toggle(); return; }
    if (PC->WasInputKeyJustPressed(EKeys::F6)) { ToggleNative(); return; }
    if (!bVisiting || !Link || !IsValid(Camera)) return;
    float DX=0, DY=0;
    PC->GetInputMouseDelta(DX,DY);
    Look.Yaw += DX * .14;
    Look.Pitch = FMath::Clamp(double(Look.Pitch) + DY * .14, -80., 80.);
    Camera->SetActorRotation(Look);
    auto Axes = OasisVisitInput::Move(Look.Yaw,
        int(PC->IsInputKeyDown(EKeys::W))-int(PC->IsInputKeyDown(EKeys::S)),
        int(PC->IsInputKeyDown(EKeys::D))-int(PC->IsInputKeyDown(EKeys::A)));
    Link->SetMotion(FVector(Axes.Forward,Axes.Right,0),Look.Vector());
    Link->SetActions(false,false,PC->WasInputKeyJustPressed(EKeys::SpaceBar),false,float(Look.Pitch));
    if (PC->WasInputKeyJustPressed(EKeys::E)) Link->UseDoor();
}

UStaticMeshComponent* UOasisVisitComponent::Box(FVector Position, FVector Size)
{
    auto* Shape = NewObject<UStaticMeshComponent>(Stage);
    Shape->SetMobility(EComponentMobility::Movable);
    Shape->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    Shape->SetStaticMesh(LoadObject<UStaticMesh>(nullptr,TEXT("/Engine/BasicShapes/Cube.Cube")));
    Shape->SetupAttachment(Stage->GetRootComponent());
    Shape->SetRelativeLocation(Position);
    Shape->SetRelativeScale3D(Size / 100.);
    Shape->RegisterComponent();
    return Shape;
}

void UOasisVisitComponent::Receive()
{
    if (!Controller.IsValid() || !Link) { bFailed=true; return; }
    if (!bVisiting)
    {
        Stage = GetWorld()->SpawnActor<AActor>();
        Camera = GetWorld()->SpawnActor<ACameraActor>();
        if (!Stage || !Camera) { bFailed=true; return; }
        auto* Anchor=NewObject<USceneComponent>(Stage);
        Stage->SetRootComponent(Anchor);
        Anchor->RegisterComponent();
        auto* Light=NewObject<UPointLightComponent>(Camera);
        Light->SetMobility(EComponentMobility::Movable);
        Light->SetupAttachment(Camera->GetRootComponent());
        Light->SetIntensity(5000.f);
        Light->SetAttenuationRadius(2000.f);
        Light->RegisterComponent();
        Previous = Controller->GetViewTarget();
        bWasHidden=GetOwner()->IsHidden();
        GetOwner()->SetActorHiddenInGame(true);
        GetOwner()->DisableInput(Controller.Get());
        Controller->SetViewTarget(Camera);
        bVisiting=true;
    }
    if (LastFrame!=Link->FrameId || LastScene!=Link->SceneId)
    {
        LastFrame=Link->FrameId;
        LastScene=Link->SceneId;
        const bool bNative=!NativeWorld.IsEmpty() && NativeWorld==Link->NativeWorldId
            && Link->NativeEngine==TEXT("unreal") && GetWorld()->GetMapName().EndsWith(TEXT("FirstPersonMap"));
        VisitOrigin=bNative?Link->NativeOrigin:FVector(0,0,200000);
        Stage->SetActorLocation(VisitOrigin);
        Look=FRotator(0, Link->PlayerPose.YawDegrees, 0);
        for (auto* Shape : Shapes) Shape->DestroyComponent();
        Shapes.Reset();
        GuideShape=nullptr;
        if (!Link->NativeWorldId.IsEmpty())
        {
            GuideShape=Box(Link->GuidePosition+FVector(0,0,145),FVector(52,52,52));
            Shapes.Add(GuideShape);
        }
        for (const auto& Region : Link->Regions)
        {
            const FVector P=Region.Origin, Size=Region.Size;
            if (Link->NativeWorldId.IsEmpty()) Shapes.Add(Box(P+FVector(0,0,-6),FVector(Size.X,Size.Y,12)));
            if (Region.bBounded && Link->NativeWorldId.IsEmpty()) for (int Sign : {-1,1})
            {
                Shapes.Add(Box(P+FVector(Sign*(Size.X*.5+8),0,Size.Z*.5),FVector(16,Size.Y,Size.Z)));
                Shapes.Add(Box(P+FVector(0,Sign*(Size.Y*.5+8),Size.Z*.5),FVector(Size.X,16,Size.Z)));
            }
            if (!bNative) for (const auto& B : Region.Blocks)
                if (B.Kind!=TEXT("void")) Shapes.Add(Box(P+B.Center,B.Size));
            for (const auto& D : Region.Doors)
            {
                for (int Sign : {-1,1})
                    Shapes.Add(Box(P+D.Position+FVector(-10,Sign*90,110),FVector(28,18,220)));
                Shapes.Add(Box(P+D.Position+FVector(-10,0,230),FVector(28,198,20)));
            }
        }
        UE_LOG(LogTemp,Display,TEXT("OASIS visit ready level=%d peers=%d"),Link->CurrentLevel,Link->Peers.Num());
    }
    if (GuideShape) GuideShape->SetRelativeRotation(FRotator(0,45,Link->bPortalOpen?45:0));
    if (GEngine && !Link->NearDoor.IsEmpty())
        GEngine->AddOnScreenDebugMessage(54133,.25f,FColor::Cyan,FString(TEXT("E  "))+Link->Hint);
    const auto& Self=Link->PlayerPose;
    Camera->SetActorLocationAndRotation(VisitOrigin+Self.Position+FVector(0,0,163-54*Self.CrouchAmount),Look);
    while (Visitors.Num()>Link->Peers.Num()) Visitors.Pop()->DestroyComponent();
    while (Visitors.Num()<Link->Peers.Num()) Visitors.Add(Box(FVector::ZeroVector,FVector(48,48,175)));
    for (int32 I=0;I<Visitors.Num();++I)
        Visitors[I]->SetRelativeLocation(Link->Peers[I].Position+FVector(0,0,87.5));
}

void UOasisVisitComponent::Failed(const FString& Reason)
{
    UE_LOG(LogTemp,Warning,TEXT("OASIS visit failed %s"),*Reason);
    bFailed=true;
}
void UOasisVisitComponent::ReturnHome()
{
    if (bVisiting) GetOwner()->SetActorHiddenInGame(bWasHidden);
    if (bVisiting && Controller.IsValid())
    {
        Controller->SetViewTarget(Previous.IsValid()?Previous.Get():GetOwner());
        GetOwner()->EnableInput(Controller.Get());
    }
    if (IsValid(Link)) { Link->Disconnect(); Link->DestroyComponent(); }
    if (IsValid(Camera)) Camera->Destroy();
    if (IsValid(Stage)) Stage->Destroy();
    Camera=nullptr; Stage=nullptr; Link=nullptr; GuideShape=nullptr;
    Visitors.Reset(); Shapes.Reset(); LastScene.Reset(); LastFrame.Reset();
    bVisiting=false; bFailed=false;
}
void UOasisVisitComponent::EndPlay(const EEndPlayReason::Type Reason)
{
    ReturnHome();
    Super::EndPlay(Reason);
}
