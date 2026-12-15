#pragma once
#include <cmath>

namespace OasisMath
{
    struct Triple { double X, Y, Z; };
    inline Triple Position(double X, double Y, double Z) { return {-Z*100, X*100, Y*100}; }
    inline Triple Direction(double X, double Y, double Z) { return {-Z, X, Y}; }
    inline Triple Input(double Forward, double Right) { return {Right, 0, -Forward}; }
    inline double Yaw(double Forward, double Right) { return std::atan2(-Right, Forward); }
}
