# CameraMaster FAQ

[Installation and first move](README.md)

For detailed instructions on rig setup, motion and effects, see `Documentation/CameraMaster User Guide.md`.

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

Double-click a target to preview its framing. Move the playhead to end the preview. If a preview persists, deselect cameras and click **Refresh Scene**.

To add another visit, move the playhead to the new time, single-click the target and click **◆**. Previous and Next seek an existing visit when one exists. For an unkeyed target, they leave the playhead where it is.

### How can the same target have two different camera distances?

At the first visit, select the target, enable **Override Distance**, enter a positive pixel value and click **◆**. Repeat at the second visit with another value. Turn off the override to follow **Global Distance**. Click **Apply** after changing the global value.

The slashed diamond removes the matching Target key and its paired distance key at the playhead. Other visits remain intact.

### Why did my framing or motion change after I edited the timeline?

- When moving a Target key manually, move its corresponding **CM Shot Distance** key with it.
- Transition overrides use the two bounding key times. After retiming, refresh the scene and check the affected rows for lost overrides.
- Reordering slots changes which layers existing key numbers reference. Check the route after reordering or removing targets.

## Motion and effects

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
