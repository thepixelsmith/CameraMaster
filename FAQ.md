# CameraMaster FAQ

Version 0.7.2

[Installation and first move](README.md)

For detailed instructions on rig setup, motion and effects, see `CameraMaster User Guide.md`.

## Setup and rigs

### Why isn’t CameraMaster in the Window menu?

Running the JSX through **Run Script File** opens a floating palette. For docking, install it in the **ScriptUI Panels** folder of the After Effects version you actually launch, then restart After Effects. See the [installation instructions](README.md#install-and-open).

### Why can’t I create or edit a rig?

Open a composition, set **Project Settings → Expressions** to **JavaScript** and unlock the controller. If you switched compositions or used Undo, deselect cameras in the timeline and click **Refresh Scene**. Check the rig dropdown before editing.

### Can I use my existing camera without losing its animation?

Select exactly one camera and click **Copy Camera**. The original stays in the composition. The duplicate keeps the camera type and lens, but CameraMaster replaces its transforms. **Update Camera** and **Refresh Scene** can edit a selected original camera directly.

### Does the animation work after I close the panel?

Yes. CameraMaster stores the controls and expressions in the composition. Keep the controller null, target layers and generated effect names intact. You can reopen the panel to make changes.

## Targets and keyframes

### Why won’t a layer appear in Add All?

Enable its 3D switch and unlock it. CameraMaster accepts 3D layers with video, excluding cameras, lights, adjustment layers and CameraMaster controllers. **Add All** appends eligible layers in timeline order, even if they are already listed.

### Why did the camera skip a target?

The list defines available destinations. The Target keyframes define the route. A key for slot 1 followed by a key for slot 3 goes straight to 3. Add a key for slot 2 between them to include that stop.

### How do I preview a target or revisit it later?

Single-click to select a target. Double-click a target to preview its framing. Move the playhead to end the preview. If a preview persists, deselect cameras and click **Refresh Scene**.

Move the playhead to an empty time, select a target and click **Add Shot**. To change a visit, select its Camera Shots row, adjust the framing and click **Update Shot**. Moving the playhead or switching tabs discards unsaved framing.

### Why didn’t the Composition viewer change?

Single-click selects a layer. Double-click it in **Target Layers** to preview. Use the **Active Camera** view. If CameraMaster reports that its camera is inactive, check which enabled camera covers the current frame and which rig is selected. Previewing leaves the camera order unchanged.

### Why is Add Shot or Update Shot disabled?

Select one target. **Add Shot** requires an empty time. **Update Shot** requires a shot exactly at the playhead. Select a **Camera Shots** row to land on the exact frame. A dash in the shot counter means the playhead is between or outside saved shots.

### Can I change the destination without changing the timing?

Select the shot, select the replacement target, adjust framing and click **Update Shot**. **Replace** in Target Layers changes the layer assigned to a slot for every visit that uses it.

### How can the same target have two different camera distances?

At the first visit, select the target, enable **Override Distance**, enter a positive pixel value and click **Add Shot**. Repeat at the second visit with another value. Turn off the override to follow **Global Distance**. Click **Apply** after changing the global value.

**Delete Shot** removes the matching Target key and its paired distance key at the playhead. Other visits remain intact.

### Why doesn’t the camera move when I resize a fitted target?

Fit and Fill set Override Distance using the target’s bounds at the playhead. Click **Update Shot** to recalculate a saved visit after resizing. Fit shows the entire layer at 100%. Fill covers the frame at 100% and can crop the edges. Lower percentages give more room. Higher percentages move closer.

### Why did my framing or motion change after I edited the timeline?

- When moving a Target key manually, move its corresponding **CM Shot Distance** key with it.
- Transition overrides use the two bounding key times. After retiming, refresh the scene and check the affected rows for lost overrides.
- Reordering slots changes which layers existing key numbers reference. Check the route after reordering or removing targets.

## Motion and effects

### Why does the camera turn back between targets?

Shortest Path chooses the shorter 3D turn on each move. In **Motion → Camera Continuity**, try **Maintain Direction** to continue a turn past 180°. Use Clockwise or Counterclockwise for a specific world axis. The setting applies to the whole rig. It preserves the destination orientation, including upside-down targets, and does not constrain where the camera travels.

### Why is the transition list empty, or why are controls disabled?

Set at least two Target keys at different times. Choose **Global Settings** or select a transition and enable **Override Global Settings**. A Cut disables travel controls. Fly Through requires zero holds and a moving departure at the next transition.

### What do the letters and asterisks in Effects mean?

The right column lists enabled effects. Global effects appear on **Global Settings**. Transition rows show local changes. An asterisk marks an override, which can also disable a global effect.

| Code | Effect |
| --- | --- |
| A | Anticipation |
| O | Overshoot |
| AB | Automatic Banking |
| CS | Camera Shake |
| IS | Impact Shake |
| CR | Camera Roll |

### How do I apply shake to only one move?

Leave the effect disabled under **Global Settings**. Select **Camera Shake** or **Impact Shake**, select the move, check **Override Global Settings** and enable the effect. For an impact, select the move arriving at the target. The two shake effects have independent overrides.

**Reset** restores factory values for the selected effect. Uncheck **Override Global Settings** to inherit global values again.

### Why does Impact Shake feel late?

An eased move can look stationary before its scheduled arrival. Enable **Automatic Timing** to estimate when the camera is within one pixel of its destination. The estimate is less precise for curved paths and animated targets.

Use **Impact Timing** to shift the burst by up to 30 frames either way. Negative values start earlier. Positive values start later. The offset follows automatic compensation. For example, if automatic timing advances the hit by 11 frames, a +3 offset puts it 8 frames before arrival.

### How do I get one smooth camera roll?

Choose **Camera Roll**, enable it and try a 15° Peak with **Ease In/Out**. **In** rolls and returns in the first half of travel. **Out** uses the second half. **Both** performs one roll across the entire move. Each returns to the underlying target orientation. Negative Peak reverses the tilt.

If the view still rotates, check the target’s own rotation, Automatic Banking and both shake effects. On an older rig, deselect timeline cameras and use **Refresh Scene** to update the roll expression.

## Cleanup

### What does Delete Camera remove?

It removes the selected rig camera and controller after checking dependencies. The original copied camera and target layers remain. An unused controller source can also be removed from the Project panel. Shared sources remain.

Deletion has no confirmation dialog. If you delete the wrong rig, use **Undo**, deselect timeline cameras and click **Refresh Scene**.

### Why is deletion blocked?

Check for locked layers or another layer using the controller as a parent, track matte, Layer Control or expression reference. Resolve the dependency before retrying. Dynamically constructed expression references can escape detection, so review any custom expressions that use the rig.
