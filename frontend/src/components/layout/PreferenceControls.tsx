import { SegmentedControl } from "../common";
import { useLanguage } from "../../context/useLanguage";
import { useTheme } from "../../context/useTheme";

/** Language and theme switches: in the account menu, and on the phone's profile page. */
export function PreferenceControls() {
  const { language, setLanguage } = useLanguage();
  const { theme, setTheme } = useTheme();
  const tr = language === "tr";
  const row = "flex items-center justify-between gap-3 px-3 py-2";
  const label = "text-sm font-semibold text-text-primary";
  return (
    <>
      <div className={row}>
        <span className={label}>{tr ? "Dil" : "Language"}</span>
        <SegmentedControl
          ariaLabel={tr ? "Dil" : "Language"}
          value={language}
          onChange={setLanguage}
          items={[
            { id: "tr", label: "TR", ariaLabel: "Türkçe" },
            { id: "en", label: "EN", ariaLabel: "English" },
          ]}
        />
      </div>
      <div className={row}>
        <span className={label}>{tr ? "Tema" : "Theme"}</span>
        <SegmentedControl
          ariaLabel={tr ? "Tema" : "Theme"}
          value={theme}
          onChange={setTheme}
          items={[
            { id: "dark", label: tr ? "Koyu" : "Dark" },
            { id: "light", label: tr ? "Açık" : "Light" },
          ]}
        />
      </div>
    </>
  );
}
