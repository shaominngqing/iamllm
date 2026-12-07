export const colors = {
  ink: '#111A16',
  warm: '#F7F8F3',
  lime: '#B9E83F',
  green: '#55705F',
  violet: '#5266E8',
  dim: '#869088',
  white: '#FFFFFF',
};

export const fps = 30;

export const scenes = {
  launch: {from: 0, duration: 125},
  capabilities: {from: 125, duration: 240},
  reveal: {from: 365, duration: 115},
  deploy: {from: 480, duration: 210},
  protocols: {from: 690, duration: 240},
  tour: {from: 930, duration: 150},
  workflow: {from: 1080, duration: 205},
  operations: {from: 1285, duration: 220},
  finale: {from: 1505, duration: 190},
} as const;

export const githubUrl = 'https://github.com/shaominngqing/iamllm';
