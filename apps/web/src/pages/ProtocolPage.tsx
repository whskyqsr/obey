import { ProtocolScreen } from "../screens/ProtocolScreen";

export function ProtocolPage({ protocolId }: { protocolId: string }) {
  return <ProtocolScreen protocolId={protocolId} />;
}
