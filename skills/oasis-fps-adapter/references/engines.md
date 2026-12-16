# Native hooks

Use the matching Native Worlds lab or an OASIS checkout that provides `OasisWorld.nativeWorld` and `UOasisSpatialComponent.NativeWorldId`. In the portable lab, use its root as the SDK. F7 visits the gallery on 4322. F6 visits the imported worlds on 4336. If the engines are on different machines, loopback cannot reach a shared server. Configure a suitable authorized host separately.

## Unity

The installer embeds the SDK under Packages/org.oasis.engine and adds Assets/OasisVisit.cs. For generic projects attach OasisVisit to an active player object. Assign driver to the movement MonoBehaviour and nativeView to the gameplay Camera. Keep the visit component active when the driver stops. For projects with multiple action maps switch all gameplay input as one group. The sample uses the legacy Input Manager, so choose Both or Input Manager. For Input System-only projects bind Toggle and supply the equivalent motion and actions through OasisClient. Check the render pipeline and camera stack before play.

[ey6es/ramps](https://github.com/ey6es/ramps/tree/cee224a368cf09105c49d71e9b6478549be2185d) was authored with 2021.3.14f1. Open only its staged copy in a compatible 2022.3 editor and review the conversion. Its SampleScene contains the PlayerController and a head camera. The sample patch attaches during Start. Use F7 to enter or exit, WASD to walk, mouse to look, E near a door and Space to jump where allowed. The gallery renders at a separate visual origin. Local scene scripts may continue while visiting.

OASIS movement uses meters, Y up, forward −Z. Unity positions use (x,y,−z), yaw is negated in degrees. OasisClient.SetMotion takes Unity world directions and performs the conversion once. Reset held actions on focus loss.

## Unreal

Use a C++ project with working UnrealBuildTool. The installer enables Plugins/OasisEngine, adds the visit component and its input dependencies. For a generic project attach OasisVisitComponent to the locally possessed pawn using Blueprint or C++, once. Verify the pawn actually used by GameMode and map overrides. The sample reads physical desktop keys via the player controller. For Enhanced Input or XR, replace polling with action handlers and clear motion on Completed and Canceled. Keep a reachable exit while the native pawn has input disabled.

[Mattia92/crypt-raider](https://github.com/Mattia92/crypt-raider/tree/81c53a98438e4d3c62a957d2d1752518c717f8ab) targets UE 5.0. The repository omits Content/MedievalDungeon. In the absence of that directory the installer uses /Game/FirstPerson/Maps/FirstPersonMap and native CryptRaiderGameMode on the staged copy. No missing art is fetched. The patch adds the visit in ACryptRaiderCharacter::BeginPlay. Build CryptRaiderEditor and verify the live pawn derives from that class. F7 toggles the visit. The remote stage uses engine primitives and a separate camera. Test in Standalone as well as PIE.

The plugin converts to UE centimeters (−100z,100x,100y), yaw in degrees with inverted sign. Pass unconverted UE directions to SetMotion. Region origins are absolute in the current view, block centers and door positions are relative. Keep collision on the authoritative host. Free all transient actors on exit.
