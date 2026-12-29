# CameraMaster User Guide

Version 0.4.15

Use After Effects 2025 or later with the JavaScript expression engine. Start in a test composition.

## Open the panel

For a floating panel, choose File > Scripts > Run Script File and select CameraMaster.jsx. For docking, copy CameraMaster.jsx into the application's Scripts/ScriptUI Panels folder, restart After Effects and choose CameraMaster from Window.

## Tabs

The five tabs stay across the top, with a blue underline on the active tab. The dropdown below them selects the rig. Create or copy a camera under Rig. The panel opens Targets after creation. Manage layers, set keys and adjust distance there. Motion edits timing, easing and spatial paths. Double-click a transition to move to its start. Effects controls secondary motion. Presets remains a placeholder. The rig selector and Refresh Scene stay visible across tabs.

## Adjust numeric values

Click ▲ or ▼ beside a number to add or subtract 1. Hold Shift for 10 or Cmd+Shift (Ctrl+Shift on Windows) for 50. You can also type a precise value and press Return. Escape restores the starting value.

Arrow buttons respect each field’s limits. The custom focal length is used when you create or update a camera. Global Distance still requires Apply. The current target number uses a standard text field.

## Try a direct move

1. Open a composition with three 3D layers at different positions. Place the middle layer well above the other two so a detour is easy to spot.
2. Choose one-node or two-node and a focal length, then click Create Camera. Alternatively, select an existing camera and click Copy Camera. The duplicate uses the original camera type and lens. Its transform animation is replaced. The source stays in the composition.
3. Select each 3D layer in the timeline and click Add in the desired order. Add All selects and appends every eligible unlocked layer from top to bottom, including layers already in the list. Repeat a layer to visit it again. Adjust Global Distance in pixels and click Apply.
4. At the first frame, select slot 1 and click the diamond (◆). Two seconds later select slot 3 and click the diamond (◆). Scrub between the keys. The camera should travel straight from 1 to 3, skipping 2.
5. Double-click slot 2 to preview its framing. Move the playhead to resume animation. The Target slider and its keyframes stay unchanged.
6. Close the panel and scrub again. The controller expressions stay in the project. Use the Target slider in Effect Controls or the timeline for further animation.

## Per-target camera distance

In Targets, select a single list entry and enable Override Distance. Type a positive pixel distance or drag the slider. An asterisk marks each overridden entry. Double-click the entry to preview its framing. A second visit to the same layer can use a different distance.

- **Global Distance** applies to entries without overrides and still supports keyframes on the controller. Click Apply to change it.
- **Add Keyframe** saves the target and the enabled distance override at the playhead. If Override Distance is off, the visit follows Global Distance. A later visit to the same target can use a different distance.
- **Remove Keyframe** removes the matching Target key and its paired distance key only. When retiming manually in the timeline, move the corresponding CM Shot Distance key with its Target key.
- Reordering carries the distance with the entry. Replacing a layer keeps the slot’s framing. Removing a slot removes its saved distance.

## Reordering and keyframes

Previous and Next select the adjacent target and jump to its matching Target key. For repeated visits, navigation favors the direction you clicked, then the nearest matching key on the other side. First goes to the earliest key for the first target and Last to the latest key for the last target. An unkeyed target stays selected while you move the playhead manually. On an animated rig, selecting an unkeyed target leaves playback unchanged. Double-click to preview without moving the playhead. Editing a target distance, leaving Targets or using Refresh Scene ends the preview. Refresh Scene also clears temporary CameraMaster previews saved on unlocked rigs.

Select one entry and use the buttons beside the list to move it to the top, up one place, down one place or to the bottom. The fifth button reverses the entire list. This changes target order only.

Below navigation, the diamond sets a Target key at the playhead, replacing any key there. The slashed diamond deletes only a key matching the displayed target at that time. The indicator identifies a key at the playhead and counts all keys for the displayed target. The total counts slot numbers, so repeated visits to the same layer in different slots remain separate.

## Motion — Stage 1

Set at least two Target keys, then open Motion. Each row represents one pair of consecutive keys. Double-click a transition to jump to its start. Global Settings applies to all moves without overrides. Select one or more moves and check Override Global Settings to edit them independently. An asterisk identifies each override. With different lengths selected, the shortest interval supplies the displayed timing and graph.

- **Move** travels linearly over the full interval by default. **Cut** holds the outgoing target until the destination key.
- **Hold before**, **Travel** and **Hold after** are in seconds. Use the slider, type a number or click the arrows to step by 0.1 seconds. Changing a hold redistributes available travel time. Changing Travel keeps the leading hold where possible and assigns spare time to Hold after. Each move keeps at least one frame of travel. No Target key is moved.
- **Easing** shapes travel between holds. Native Keyframes uses the Target slider's interpolation, compressed into the travel time. For adjustable modes, use the percentage controls and Link easing strengths. The graph shows progress over time.
- **Copy** copies the first selected row. **Paste** applies it to the selection. **Reset** removes selected overrides or resets global defaults. **All** promotes the first selected settings to global defaults and clears all overrides.
- Changes apply immediately and are stored in the rig expressions. After external timeline edits, reopen Motion to rebuild the list. Overrides identify a transition by its two key times. Moving a boundary key can leave the new interval using global settings.

Try a four-second move. Set Hold before and Hold after to one second each, then choose Ease In/Out. The camera tracks the first target for one second, travels for two and tracks the destination for one.

## Stage 2 — Path and Fly Through

Select Global Settings or override one or more transitions. In Motion, switch the Timing menu to Path. A Cut bypasses the path and secondary motion.

- **Linear** travels directly between camera positions.
- **Arc** and **S-Curve** offset travel in the world XY plane. Pick Up, Down, Left, Right or Custom angle. Zero degrees points up and 90° points right. Choose pixels or a percentage of the straight-line distance. S-Curve changes sides halfway through.
- **Orbit** uses a target anchor as its center. Choose Destination anchor or a numbered target. Set the radius in pixels (zero follows Distance), sweep in degrees and direction. The camera blends into a horizontal orbit about the world Y axis, looks toward the pivot, then returns to the destination framing.
- **Bézier** uses two numerical handles. Out XYZ offsets are relative to the departure position. In XYZ offsets are relative to the arrival position. Values are in world-space pixels.

For a continuous pass, key three different target positions. On Timing, select the incoming transition and choose Fly Through. Remove both holds first. The next transition must depart immediately without a cut. The camera passes through the keyed position using the neighboring shots to smooth the turn. Fly Through skips arrival overshoot and skips anticipation on departure. The final key has no outgoing segment.

## Stage 2 — Effects

The right column shows enabled effects, separated by commas. A means Anticipation, O means Overshoot, AB means Automatic Banking, CS means Camera Shake, IS means Impact Shake and CR means Camera Roll. Global Settings lists the rig’s defaults. Transition rows list enabled local changes. Changing timing alone does not repeat the global effects on that row.

Anticipation, Overshoot, Automatic Banking and Camera Roll share the Motion tab’s transition selection, global defaults and overrides. Use the menu in Effects to switch groups and enable each effect separately. The bottom of the tab explains the displayed properties. Reset beside the menu turns off just that effect and restores its factory values for Global Settings or the selected overrides. Other effects, paths, timing and keyframes stay intact.

- **Anticipation** pulls back before traveling. Lead time is capped at 45% of the move.
- **Overshoot** reserves the end of travel for a damped oscillation. Bounce rate controls how fast the camera bounces, measured in cycles per second. Amount controls how far it moves past the target and Decay controls how quickly it settles.
- **Automatic banking** adds roll on turns. Adjust amount, maximum degrees and smoothing, or reverse the direction.
- **Camera Roll** adds one tilt and return. **In** uses only the first half of travel, **Out** only the second half and **Both** the full travel interval. Holds are excluded. On a four-second move, In peaks at one second and settles by two seconds. Out stays neutral for two seconds, peaks at three seconds and settles at four seconds. Both peaks at two seconds. The selected interval must contain at least two frames.
  - **Peak** ranges from −180° to +180°. CameraMaster measures left and right relative to the starting view using the two camera endpoints. Negative Peak reverses the tilt. For moves with no sideways displacement, the sign of Peak sets the direction.
  - **Easing** shapes the tilt and return separately using the same curve. **Ease In/Out** preserves the smooth default, slowing at the peak and both endpoints. **Linear** uses constant speed in each direction. **Ease In** accelerates on each leg and **Ease Out** decelerates. Easing leaves the peak time and travel duration unchanged.
  - **Updating an older rig** — Deselect timeline cameras, choose the rig and click **Refresh Scene**. This updates its CameraMaster orientation expression. Peak and mode carry over. Older rigs default to Ease In/Out.

Overshoot has Position, Rotation and Zoom switches. Zoom uses the change in animated Zoom across the travel interval. A static lens stays still. CameraMaster preserves existing Zoom keys and refuses to replace a custom Zoom expression. Older rigs retain their existing Inertia settings for playback. New rigs use easing for acceleration and deceleration.

Try a four-second Arc with 25% magnitude and Automatic banking. Compare it to an S-Curve, then try reversing the bank. Timing and keys stay fixed. The graph shows the timing curve before spatial paths and effects.

## Camera Shake and Impact Shake

Choose **Global Settings** for the whole rig. To customize one or more moves, select them and check **Override Global Settings**. Each shake effect has its own overrides, marked with an asterisk in its list. An override starts with the global values at the playhead. Uncheck Override to follow global values and their animation again.

To keep one move steady, enable its Camera Shake override and turn off Enable Camera Shake. Reset restores the selected effect’s factory values and leaves the override in place. Double-click previews show clean framing without shake.

- **Camera Shake** adds repeatable position and rotation movement. Choose Subtle, Handheld or Earthquake. Adjust Intensity, Speed and Smooth, or change Seed to vary the pattern. Choose Entire Animation, Transitions Only or Holds Only. Fade times are in seconds. On an overridden move, fades stay within that move’s keyframes.
- **Impact Shake** adds a short burst when the camera arrives, including the start of Hold After. Choose the transition that arrives at the target. With no hold its burst continues into the next move without shifting keys. Strength controls amplitude, Speed controls vibration rate, Duration limits the burst and Decay controls how quickly it settles.
  - **Impact Timing** shifts the burst by −30 to +30 whole frames. Use negative values for an earlier hit or positive values for a delay. The default is 0. The burst still belongs to its incoming move even if it crosses a keyframe.
  - **Automatic Timing** is off by default. Turn it on to advance the burst when an eased move appears to settle early. It estimates the remaining distance from the easing curve and the distance between camera endpoints, looking back at most 30 frames or the last quarter of travel, whichever is shorter. It triggers when the estimate falls within one pixel. This is an approximation for curved paths and animated targets. Linear moves, cuts and Fly Through keep their scheduled arrival.
  - The manual offset applies after automatic compensation. For example, if Automatic Timing advances the burst by 11 frames, setting Impact Timing to +3 places the burst 8 frames before arrival. Reset returns timing to 0 and disables automatic compensation.

Use the controller’s CM Shake Intensity and CM Impact Strength sliders to animate strength. Reset preserves existing slider keyframes.

## Update Camera and Refresh Scene

Select one camera layer in the timeline, choose the node type and lens on Rig, then click either button. Both apply the displayed settings directly to that layer, including an original camera selected outside CameraMaster. Deselect cameras before using Refresh Scene solely to rescan the composition.

Matching settings make no project changes. A new focal length changes Zoom at the playhead when animated, retaining other keys. An enabled Zoom expression takes precedence and the panel reports that the lens stayed unchanged. Switching node type preserves the point of interest data but can change the shot because only a two-node camera aims at that point.

## Delete Camera

Select the controller in the rig dropdown, open Rig and click Delete Camera. Deletion runs immediately after dependency checks and can be undone in one step. It leaves the original camera, target layers and other rigs in place. Deselect cameras and click Refresh Scene after Undo.

If another layer uses the controller as a parent, track matte, Layer Control or directly referenced expression input, resolve the dependency first. Dynamically constructed expression references may escape detection. Shared null sources stay in the Project panel. Earlier rigs need their original matching controller and camera names and parent relationship for deletion.

## Prototype limits

With cameras deselected, click Refresh Scene after changing compositions, renaming or deleting targets, or undoing edits. Moving slots changes which layers the existing numbers reference. Keep generated effect names unchanged. The rig follows live targets. It interpolates orientation by Euler axis, so check large compound rotations and nonuniform parent scales carefully. Automatic generation, baking, capture, advanced framing and focus are later milestones.
