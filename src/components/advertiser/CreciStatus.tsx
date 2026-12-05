import type { BrokerRecord } from "@/lib/data/advertiser";

export function CreciStatus({ broker }: { broker: Pick<BrokerRecord, "creci_status" | "creci_rejection_reason"> }) {
  if (broker.creci_status === "approved") {
    return <p role="status" className="rounded-lg bg-brand-50 px-4 py-3 text-sm text-brand-900"><strong>CRECI verificado.</strong> Seus anúncios mostram o selo &quot;Corretor verificado&quot;.</p>;
  }
  if (broker.creci_status === "pending") {
    return (
      <p role="status" className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
        <strong>CRECI em análise.</strong> Conferimos o número na consulta pública do CRECI do seu estado e os documentos enviados,
        normalmente em até 1 dia útil. Enquanto isso, você já pode preparar os anúncios.
      </p>
    );
  }
  return (
    <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">
      <strong>CRECI não aprovado.</strong> {broker.creci_rejection_reason ?? "Confira os dados e envie de novo."}
    </p>
  );
}
