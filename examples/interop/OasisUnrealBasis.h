#pragma once
#include "CoreMinimal.h"

// Unreal default centimetres. Seed and tile keys must remain int64.
namespace OasisBasis
{
    inline FVector Position(const FVector& P) { return FVector(-P.Z, P.X, P.Y) * 100.0; }
    inline FVector ToOasis(const FVector& P) { return FVector(P.Y, P.Z, -P.X) / 100.0; }
    inline FVector Direction(const FVector& V) { return FVector(-V.Z, V.X, V.Y); }
    inline FVector Forward(double YawRadians)
    {
        return FVector(FMath::Cos(YawRadians), -FMath::Sin(YawRadians), 0.0);
    }
    inline bool TryYaw(const FVector& UEForward, double& OutRadians)
    {
        if (UEForward.X * UEForward.X + UEForward.Y * UEForward.Y <= 1e-12) return false;
        OutRadians = FMath::Atan2(-UEForward.Y, UEForward.X);
        return true;
    }
}
