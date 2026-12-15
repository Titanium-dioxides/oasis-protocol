// Unity-side math, independent of UnityEngine. Copy X,Y,Z to UnityEngine.Vector3.
// Serialize seeds as Int64, never System.Single. Coordinates in metres.
using System;
using System.Numerics;

public static class OasisUnityBasis
{
    public static Vector3 FromOasis(Vector3 p) => new Vector3(p.X, p.Y, -p.Z);
    public static Vector3 ToOasis(Vector3 p) => FromOasis(p);

    public static Vector3 Forward(double yawRadians) =>
        new Vector3((float)-Math.Sin(yawRadians), 0, (float)Math.Cos(yawRadians));

    public static double Yaw(Vector3 unityForward)
    {
        if (unityForward.X * unityForward.X + unityForward.Z * unityForward.Z <= 1e-12)
            throw new ArgumentException("Keep the last horizontal heading");
        return Math.Atan2(-unityForward.X, unityForward.Z);
    }
}
