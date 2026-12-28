// Sponsor packages for sponsor.html. Montréal is half the Toronto price; both cities together are 15% off.
export interface Package { id: string; name: string; toronto: number; spots: string; best?: boolean; plus: string; features: string[] }

export const packages: Package[] = [
  { id: "industry", name: "Industry Partner", toronto: 8000, spots: "8 spots", plus: "Includes:",
    features: ["10×10 ft booth", "2 Pioneer + 3 Explorer passes", "Logo on the website and signage", "Lead scans at your booth", "1 social post"] },
  { id: "strategic", name: "Strategic Partner", toronto: 20000, spots: "4 spots", best: true, plus: "Everything in Industry, plus:",
    features: ["10×20 ft booth", "2 more Pioneer + 4 more Explorer passes", "A panel seat or lightning talk", "CEO dinner · 2 seats", "2 social posts and a newsletter feature"] },
  { id: "founding", name: "Founding Partner", toronto: 50000, spots: "1 only", plus: "Everything in Strategic, plus:",
    features: ["“Metatron Summit, presented by …” naming", "20×20 ft booth", "Welcome remarks on stage", "A fireside chat", "Logo on stage and in all emails", "CEO dinner · 5 seats", "4 social posts"] },
];

/** The same packages in French, by id; prices are shared. */
export const packagesFr: Record<string, Pick<Package, "name" | "spots" | "plus" | "features">> = {
  industry: { name: "Partenaire Industrie", spots: "8 places", plus: "Comprend :",
    features: ["Kiosque de 10 × 10 pi", "2 laissez-passer Pionnier + 3 Explorateur", "Logo sur le site Web et la signalétique", "Numérisation des contacts à votre kiosque", "1 publication sur les réseaux sociaux"] },
  strategic: { name: "Partenaire Stratégique", spots: "4 places", plus: "Tout ce qu’offre Industrie, plus :",
    features: ["Kiosque de 10 × 20 pi", "2 laissez-passer Pionnier + 4 Explorateur supplémentaires", "Une place à une table ronde ou une présentation éclair", "Souper avec le PDG · 2 places", "2 publications sur les réseaux sociaux et une mention dans l’infolettre"] },
  founding: { name: "Partenaire Fondateur", spots: "Une seule place", plus: "Tout ce qu’offre Stratégique, plus :",
    features: ["Appellation « Sommet Metatron, présenté par… »", "Kiosque de 20 × 20 pi", "Mot de bienvenue sur scène", "Une causerie", "Logo sur scène et dans tous les courriels", "Souper avec le PDG · 5 places", "4 publications sur les réseaux sociaux"] },
};

export const oneOffsFr = [
  { name: "Partenaire des prix du hackathon", text: "votre nom sur les prix remis aux meilleures nouvelles applications Metatron Guardian." },
  { name: "Réception en soirée", text: "soyez l’hôte de la réception qui clôt le jour 1." },
];

export const oneOffs = [
  { name: "Hackathon prize partner", toronto: 7500, text: "your name on the prizes for the best new Metatron Guardian apps." },
  { name: "Evening reception", toronto: 10000, text: "host the evening reception that closes Day 1." },
];

export const cad = (dollars: number) => "CA$" + dollars.toLocaleString("en-CA");
export const montreal = (toronto: number) => toronto / 2;
export const bothCities = (toronto: number) => Math.round(toronto * 1.5 * 0.85);
