declare module 'relationship.js' {
  interface RelationshipOptions {
    text: string;
    target?: string;
    sex?: 0 | 1; // 0 = female, 1 = male (gender of "me")
    type?: 'default' | 'chain' | 'pair';
    reverse?: boolean;
    mode?: string;
  }
  function relationship(options: RelationshipOptions): string[];
  namespace relationship {
    function setMode(name: string, data: Record<string, string[]>): void;
    const dataCount: number;
  }
  export default relationship;
}

declare module 'relationship.js/mode' {
  interface RegionalMode {
    name: string;
    data: Record<string, string[]>;
  }
  const modes: { guangdong: RegionalMode; north: RegionalMode };
  export default modes;
}
