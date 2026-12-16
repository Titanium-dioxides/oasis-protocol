#include "OasisMath.h"
#include "OasisVisitInput.h"
#include <cstdio>
static void Emit(const char* Label,double Yaw,double Forward,double Right)
{
    auto Dir=OasisVisitInput::Move(Yaw,Forward,Right);
    auto View=OasisVisitInput::Move(Yaw,1,0);
    auto Wire=OasisMath::Input(Dir.Forward,Dir.Right);
    std::printf("\"%s\":{\"x\":%.12g,\"z\":%.12g,\"yaw\":%.12g}",Label,Wire.X,Wire.Z,OasisMath::Yaw(View.Forward,View.Right));
}
int main()
{
    std::printf("{"); Emit("forward",0,1,0);
    std::printf(","); Emit("right",90,1,0);
    std::printf(","); Emit("left",-90,1,0);
    std::printf(","); Emit("stop",0,0,0);
    auto P=OasisMath::Position(2,1.63,-3);
    std::printf(",\"position\":[%.10g,%.10g,%.10g]}",P.X,P.Y,P.Z);
}
