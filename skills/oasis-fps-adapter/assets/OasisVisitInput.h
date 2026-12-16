#pragma once
#include <cmath>
namespace OasisVisitInput
{
    struct Axes { double Forward, Right; };
    inline Axes Move(double YawDegrees, double Forward, double Right)
    {
        const double A = YawDegrees * 0.017453292519943295;
        const double C = std::cos(A), S = std::sin(A);
        const double N = std::sqrt(Forward*Forward + Right*Right);
        const double Scale = N > 1.0 ? 1.0/N : 1.0;
        return {(Forward*C - Right*S)*Scale, (Forward*S + Right*C)*Scale};
    }
}
