# CameraMaster

**Version 0.7.2 · After Effects ScriptUI panel · Prototype**

CameraMaster animates a camera between 3D layers in an After Effects composition. Choose the layers, add a shot for each visit, then adjust the path, timing and effects. The camera follows each layer’s position and orientation. Use Manual Distance to aim at the anchor point, or choose Fit or Fill under Override Distance to frame the layer bounds for each visit.

[Download or open CameraMaster.jsx](CameraMaster.jsx) · [Frequently asked questions](FAQ.md)

For detailed instructions on rig setup, motion and effects, see `CameraMaster User Guide.md`.

## What changed in 0.7.2

**Target Layers** lists available destinations. **Camera Shots** lists saved visits in time order. Single-click a target to select it. Double-click to preview it without moving the playhead or writing keys. If another camera is active, check the panel’s status message.

- **Add Shot** saves the selected target and framing at an empty time.
- **Update Shot** changes the visit at the playhead. Select its Camera Shots row to load it first.
- **Delete Shot** removes the visit at the playhead, including its paired distance key.

Changing targets, moving the playhead or leaving Targets discards unsaved framing. **Global Distance → Apply** changes the rig immediately.

## Install and open

The prototype targets After Effects 2025 or later. Automated host tests have run in After Effects 2026. In **File → Project Settings → Expressions**, choose **JavaScript**.

To try the panel without installing it, choose **File → Scripts → Run Script File** and select `CameraMaster.jsx`. It opens as a floating palette.

To install a dockable panel on macOS, copy **only** `CameraMaster.jsx` into the application’s `Scripts/ScriptUI Panels` folder. For After Effects 2026, the usual location is shown below.

```text
/Applications/Adobe After Effects 2026/Scripts/ScriptUI Panels/
```

Restart After Effects, open **Window → CameraMaster** and dock the panel. The script is self-contained. The documentation and reference files are optional.

## Make your first camera move

Start in a test composition at least five seconds long. Create two text layers, name them **Title** and **Detail**, enable the 3D switch on both and place them apart horizontally.

1. In **Rig**, choose a camera type and lens, then click **Create Camera**. CameraMaster creates a camera and a 3D controller null and opens **Targets**.
2. Select **Title** in the timeline and click **Add**. Repeat for **Detail**. The numbered entries are called slots.
3. At 0 seconds, single-click **Title** to select it or double-click to preview it. Click **Add Shot**.
4. Move the playhead to 4 seconds, single-click **Detail** and click **Add Shot** again. Scrub the timeline. The camera should travel directly from Title to Detail.
5. In **Motion**, choose **Global Settings**. Set **Hold before** and **Hold after** to 1 second each. Play the composition. The camera now holds for one second, travels for two and holds for one. Both keyframes stay in place.

To return to Title, extend the composition if needed, move the playhead to a later time and single-click **Title** before adding another key. The navigation arrows follow saved shots chronologically. You can reuse the same target with different framing each time.

## Find a control

| Tab | What you can do |
| --- | --- |
| Rig | Create a camera, copy an existing one, update lens and node settings, or delete the selected rig. |
| Targets | Add, replace and reorder 3D layers. Preview framing and add, update or delete shots. |
| Motion | Edit holds, travel time, easing and paths. Set rig-wide rotation in Camera Continuity above the transition list. Choose Move, Cut or Fly Through. |
| Effects | Add Anticipation, Overshoot, Automatic Banking, Camera Roll, Camera Shake or Impact Shake. |
| Presets | Reserved for a future release. Camera Shake presets are available under Effects. |

For a change to one move, select its row in **Motion** or **Effects** and check **Override Global Settings**. Double-clicking a Motion row takes you to the start of that transition.

## Working with existing projects

- **Copy Camera** leaves the source camera in place. CameraMaster replaces the duplicate’s transform animation with rig controls.
- **Camera Continuity** upgrades older rigs to quaternion rotation when selected or refreshed. Review the movement between keys before saving.
- **Refresh Scene** can apply the displayed lens and node settings to a selected timeline camera. Deselect cameras first when you only want to refresh the rig list.
- **Delete Camera** runs immediately after dependency checks. Use Undo to reverse it.
- The generated expressions stay in the project when you close the panel. Keep the controller and its generated effect names intact. Baking to independent camera keyframes is unavailable in this version.

CameraMaster is open source under the GNU General Public License v3. See [LICENSE](LICENSE).

See the [FAQ](FAQ.md) for retiming, missing targets, camera roll, impact timing and rig cleanup.
