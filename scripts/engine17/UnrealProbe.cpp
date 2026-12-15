#include "../../engine/unreal/OasisEngine/Source/OasisEngine/Public/OasisMath.h"
#include <cstdio>

static void Vector(const char* Key, OasisMath::Triple V)
{
    std::printf("\"%s\":[%.9g,%.9g,%.9g],",Key,V.X,V.Y,V.Z);
}
int main()
{
    using namespace OasisMath;
    std::printf(R"({"suite":"oasis-conformance/1.7.0","basis":"z-up-pos-x-cm","profile":"math",)");
    Vector("position",Position(2,1.6,-3));
    Vector("forward",Direction(0,0,-1));
    Vector("shift",Position(0,0,24));
    auto Axis=Input(.8,.6);
    std::printf(R"("input":{"x":%.9g,"z":%.9g,"yaw":%.9g}})",Axis.X,Axis.Z,Yaw(0,-1));
}
