import { Card, PageHeader } from "./common";
import { ModelChangelogContent } from "./prediction/ModelChangelogModal";
import { useLanguage } from "../context/useLanguage";

export default function ModelChangelogTab() {
  const { language } = useLanguage();
  const tr = language === "tr";

  return (
    <div className="space-y-4">
      <PageHeader
        title={tr ? "Model Değişiklik Notları" : "Model Changelog"}
        subtitle={
          tr
            ? "Her güncellemede neyin değiştiği ve neyin aynı kaldığı. Metrikler 5 sezonluk walk-forward testinden (2021-22..2025-26), düşük olan daha iyi."
            : "What changed and what stayed the same in each update. Metrics come from the 5-season walk-forward test (2021-22..2025-26); lower is better."
        }
      />
      <Card padding="md">
        <ModelChangelogContent />
      </Card>
    </div>
  );
}
