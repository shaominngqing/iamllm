import React from 'react';
import {Composition} from 'remotion';
import {CloseAILaunch} from './CloseAILaunch';

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="CloseAILaunch"
      component={CloseAILaunch}
        durationInFrames={1695}
      fps={30}
      width={1920}
      height={1080}
    />
  );
};
