import React from 'react';
import { Composition } from 'remotion';
import { Overlay } from './Overlay';
import { DEFAULT_OVERLAY_PROPS, type OverlayProps } from './types';

/**
 * Registers the transparent motion-graphics overlay composition. Metadata (fps,
 * size, duration) is driven entirely by input props so the compositor can frame-lock
 * the overlay to the FFmpeg base render (ARCHITECTURE.md §8).
 */
export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="overlay"
      component={Overlay}
      durationInFrames={DEFAULT_OVERLAY_PROPS.durationInFrames}
      fps={DEFAULT_OVERLAY_PROPS.fps}
      width={DEFAULT_OVERLAY_PROPS.width}
      height={DEFAULT_OVERLAY_PROPS.height}
      defaultProps={DEFAULT_OVERLAY_PROPS}
      calculateMetadata={({ props }: { props: OverlayProps }) => ({
        durationInFrames: Math.max(1, Math.round(props.durationInFrames)),
        fps: props.fps,
        width: props.width,
        height: props.height,
      })}
    />
  );
};
