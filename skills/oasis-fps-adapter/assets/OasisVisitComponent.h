#pragma once
#include "CoreMinimal.h"
#include "Components/ActorComponent.h"
#include "OasisVisitComponent.generated.h"

class UOasisSpatialComponent;
class ACameraActor;
class APlayerController;
class UStaticMeshComponent;

UCLASS(ClassGroup=(OASIS), meta=(BlueprintSpawnableComponent))
class OASISENGINE_API UOasisVisitComponent : public UActorComponent
{
    GENERATED_BODY()
public:
    UOasisVisitComponent();
    UPROPERTY(EditAnywhere, Category="OASIS") FString Server = TEXT("http://127.0.0.1:4322");
    UPROPERTY(EditAnywhere, Category="OASIS") FString NativeServer = TEXT("http://127.0.0.1:4336");
    UPROPERTY(EditAnywhere, Category="OASIS") FString NativeWorld;
    UFUNCTION(BlueprintCallable, Category="OASIS") void Toggle();
    UFUNCTION(BlueprintCallable, Category="OASIS") void ToggleNative();
    virtual void TickComponent(float Dt, ELevelTick Type, FActorComponentTickFunction* Fn) override;
    virtual void EndPlay(const EEndPlayReason::Type Reason) override;
private:
    UPROPERTY() UOasisSpatialComponent* Link = nullptr;
    UPROPERTY() ACameraActor* Camera = nullptr;
    UPROPERTY() AActor* Stage = nullptr;
    UPROPERTY() TArray<UStaticMeshComponent*> Shapes;
    UPROPERTY() TArray<UStaticMeshComponent*> Visitors;
    TWeakObjectPtr<APlayerController> Controller;
    TWeakObjectPtr<AActor> Previous;
    FRotator Look = FRotator::ZeroRotator;
    FString LastFrame, LastScene;
    FVector VisitOrigin = FVector::ZeroVector;
    bool bWasHidden = false;
    UPROPERTY() UStaticMeshComponent* GuideShape = nullptr;
    void Visit(const FString& Endpoint);
    bool bVisiting = false, bFailed = false;
    UFUNCTION() void Receive();
    UFUNCTION() void Failed(const FString& Reason);
    UStaticMeshComponent* Box(FVector Position, FVector Size);
    void ReturnHome();
};
