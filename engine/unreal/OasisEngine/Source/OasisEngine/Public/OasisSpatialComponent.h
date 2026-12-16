#pragma once
#include "CoreMinimal.h"
#include "Components/ActorComponent.h"
#include "OasisSpatialComponent.generated.h"

USTRUCT(BlueprintType)
struct OASISENGINE_API FOasisPose
{
    GENERATED_BODY()
    UPROPERTY(BlueprintReadOnly, Category="OASIS") float CrouchAmount = 0;
    UPROPERTY(BlueprintReadOnly, Category="OASIS") bool bAirborne = false;
    UPROPERTY(BlueprintReadOnly, Category="OASIS") FString Id;
    UPROPERTY(BlueprintReadOnly, Category="OASIS") FString DisplayName;
    UPROPERTY(BlueprintReadOnly, Category="OASIS") FString Tint;
    UPROPERTY(BlueprintReadOnly, Category="OASIS") FVector Position = FVector::ZeroVector;
    UPROPERTY(BlueprintReadOnly, Category="OASIS") float YawDegrees = 0;
};

USTRUCT(BlueprintType)
struct OASISENGINE_API FOasisBlock
{
    GENERATED_BODY()
    UPROPERTY(BlueprintReadOnly, Category="OASIS") FString Kind;
    UPROPERTY(BlueprintReadOnly, Category="OASIS") FVector Center = FVector::ZeroVector;
    UPROPERTY(BlueprintReadOnly, Category="OASIS") FVector Size = FVector::ZeroVector;
};

USTRUCT(BlueprintType)
struct OASISENGINE_API FOasisDoor
{
    GENERATED_BODY()
    UPROPERTY(BlueprintReadOnly, Category="OASIS") FString Id;
    UPROPERTY(BlueprintReadOnly, Category="OASIS") FString Label;
    UPROPERTY(BlueprintReadOnly, Category="OASIS") FString Title;
    UPROPERTY(BlueprintReadOnly, Category="OASIS") FVector Position = FVector::ZeroVector;
};

USTRUCT(BlueprintType)
struct OASISENGINE_API FOasisRegion
{
    GENERATED_BODY()
    UPROPERTY(BlueprintReadOnly, Category="OASIS") FString Key;
    UPROPERTY(BlueprintReadOnly, Category="OASIS") FVector Origin = FVector::ZeroVector;
    UPROPERTY(BlueprintReadOnly, Category="OASIS") FVector Size = FVector::ZeroVector;
    UPROPERTY(BlueprintReadOnly, Category="OASIS") bool bBounded = false;
    UPROPERTY(BlueprintReadOnly, Category="OASIS") TArray<FOasisBlock> Blocks;
    UPROPERTY(BlueprintReadOnly, Category="OASIS") TArray<FOasisDoor> Doors;
};

DECLARE_DYNAMIC_MULTICAST_DELEGATE(FOasisUpdate);
DECLARE_DYNAMIC_MULTICAST_DELEGATE_OneParam(FOasisFailure, const FString&, Reason);

UCLASS(ClassGroup=(OASIS), meta=(BlueprintSpawnableComponent))
class OASISENGINE_API UOasisSpatialComponent : public UActorComponent
{
    GENERATED_BODY()
public:
    UOasisSpatialComponent();
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category="OASIS") bool bUnified = false;
    UPROPERTY(BlueprintReadOnly, Category="OASIS") TArray<FString> Capabilities;
    UFUNCTION(BlueprintCallable, Category="OASIS") void SetActions(bool bCrouch, bool bSprint, bool bJumpPressed, bool bDive, float PitchDegrees);
    UFUNCTION(BlueprintCallable, Category="OASIS") void Connect(FString Server, int32 StartLevel = 0);
    UFUNCTION(BlueprintCallable, Category="OASIS") void SetMotion(FVector WorldDirection, FVector ViewForward);
    UFUNCTION(BlueprintCallable, Category="OASIS") void UseDoor();
    UFUNCTION(BlueprintCallable, Category="OASIS") void Assist();
    UFUNCTION(BlueprintCallable, Category="OASIS") void Disconnect();

    UPROPERTY(BlueprintAssignable, Category="OASIS") FOasisUpdate OnSnapshot;
    UPROPERTY(BlueprintAssignable, Category="OASIS") FOasisUpdate OnRegionsChanged;
    UPROPERTY(BlueprintAssignable, Category="OASIS") FOasisFailure OnError;
    UPROPERTY(BlueprintReadOnly, Category="OASIS") FOasisPose PlayerPose;
    UPROPERTY(BlueprintReadOnly, Category="OASIS") TArray<FOasisPose> Peers;
    UPROPERTY(BlueprintReadOnly, Category="OASIS") TArray<FOasisRegion> Regions;
    UPROPERTY(BlueprintReadOnly, Category="OASIS") int32 CurrentLevel = -1;
    UPROPERTY(BlueprintReadOnly, Category="OASIS") FString FrameId;
    UPROPERTY(BlueprintReadOnly, Category="OASIS") FString SceneId;
    UPROPERTY(BlueprintReadOnly, Category="OASIS") FString NearDoor;
    UPROPERTY(BlueprintReadOnly, Category="OASIS") FString Hint;
    UPROPERTY(BlueprintReadOnly, Category="OASIS") FString NativeWorldId;
    UPROPERTY(BlueprintReadOnly, Category="OASIS") FString NativeEngine;
    UPROPERTY(BlueprintReadOnly, Category="OASIS") FVector NativeOrigin = FVector::ZeroVector;
    UPROPERTY(BlueprintReadOnly, Category="OASIS") FVector GuidePosition = FVector::ZeroVector;
    UPROPERTY(BlueprintReadOnly, Category="OASIS") FString GuideLine;
    UPROPERTY(BlueprintReadOnly, Category="OASIS") FString WorldEvent;
    UPROPERTY(BlueprintReadOnly, Category="OASIS") bool bPortalOpen = false;
    UPROPERTY(BlueprintReadOnly, Category="OASIS") FString CreatorRoute;
    UPROPERTY(BlueprintReadOnly, Category="OASIS") FString WorldId;
    UPROPERTY(BlueprintReadOnly, Category="OASIS") FString WorldTitle;
    UPROPERTY(BlueprintReadOnly, Category="OASIS") FString InstanceId;
    UPROPERTY(BlueprintReadOnly, Category="OASIS") FString TravellerId;
    UPROPERTY(BlueprintReadOnly, Category="OASIS") TArray<FString> PortableAssets;

protected:
    virtual void TickComponent(float Delta, ELevelTick TickType, FActorComponentTickFunction* Tick) override;
    virtual void EndPlay(const EEndPlayReason::Type Reason) override;

private:
    void Send(const FString& Operation);
    void Receive(int32 Code, const FString& Body);
    void ResetState();
    FString Base, Session, Queued, Door;
    FVector Motion = FVector::ZeroVector;
    double Facing = 0;
    bool bLow = false, bFast = false, bJump = false, bUnder = false;
    float Pitch = 0;
    int32 Entrance = 0;
    int64 Sequence = 0, Generation = 0;
    bool bBusy = false;
    float Delay = 0;
};
