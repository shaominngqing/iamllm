import React from 'react';
import {Audio} from '@remotion/media';
import {AbsoluteFill, Sequence, staticFile} from 'remotion';
import {Grain} from './components';
import {
  CapabilitiesScene,
  DeployScene,
  FinaleScene,
  LaunchScene,
  OperationsScene,
  ProductTourScene,
  ProtocolScene,
  RevealScene,
  WorkflowScene,
} from './scenes';
import {scenes} from './theme';

const narration = [
  {scene: scenes.launch, file: '01-launch.m4a'},
  {scene: scenes.capabilities, file: '02-capabilities.m4a'},
  {scene: scenes.reveal, file: '04-reveal.m4a'},
  {scene: scenes.deploy, file: '05-deploy.m4a'},
  {scene: scenes.protocols, file: '06-protocols.m4a'},
  {scene: scenes.tour, file: '07-tour.m4a'},
  {scene: scenes.workflow, file: '08-workflow.m4a'},
  {scene: scenes.operations, file: '09-management.m4a'},
  {scene: scenes.finale, file: '10-finale.m4a'},
];

export const CloseAILaunch: React.FC = () => {
  return (
    <AbsoluteFill style={{background: '#111A16'}}>
      <Sequence from={scenes.launch.from} durationInFrames={scenes.launch.duration}>
        <LaunchScene />
      </Sequence>
      <Sequence from={scenes.capabilities.from} durationInFrames={scenes.capabilities.duration}>
        <CapabilitiesScene />
      </Sequence>
      <Sequence from={scenes.reveal.from} durationInFrames={scenes.reveal.duration}>
        <RevealScene />
      </Sequence>
      <Sequence from={scenes.deploy.from} durationInFrames={scenes.deploy.duration}>
        <DeployScene />
      </Sequence>
      <Sequence from={scenes.protocols.from} durationInFrames={scenes.protocols.duration}>
        <ProtocolScene />
      </Sequence>
      <Sequence from={scenes.tour.from} durationInFrames={scenes.tour.duration}>
        <ProductTourScene />
      </Sequence>
      <Sequence from={scenes.workflow.from} durationInFrames={scenes.workflow.duration}>
        <WorkflowScene />
      </Sequence>
      <Sequence from={scenes.operations.from} durationInFrames={scenes.operations.duration}>
        <OperationsScene />
      </Sequence>
      <Sequence from={scenes.finale.from} durationInFrames={scenes.finale.duration}>
        <FinaleScene />
      </Sequence>

      {narration.map(({scene, file}) => (
        <Sequence
          key={file}
          from={scene.from + 6}
          durationInFrames={scene.duration - 8}
          name={`Narration ${file}`}
        >
          <Audio src={staticFile(`audio/${file}`)} volume={1} />
        </Sequence>
      ))}

      <Grain />
    </AbsoluteFill>
  );
};
