export type Provenance = 'ASSERTED' | 'DERIVED' | 'HYPOTHESIS_SIGNAL';

export interface Attribution {
  license: 'CC0-1.0' | 'CC-BY-NC-4.0';
  group?: string;
  sources?: string[];
}

export interface Finding {
  id: string;
  title: string;
  provenance: Provenance;
  credits?: Attribution[];
  cluster?: 'cycle' | 'hub';
  oneMode?: boolean;
}
