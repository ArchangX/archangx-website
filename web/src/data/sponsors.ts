// Sponsor packages for sponsor.html. Montréal is half the Toronto price; both cities together are 15% off.
export interface Package { id: string; name: string; toronto: number; spots: string; best?: boolean; plus: string; features: string[] }

export const packages: Package[] = [
  { id: "industry", name: "Industry Partner", toronto: 8000, spots: "8 spots", plus: "Includes:",
    features: ["10×10 booth", "2 Pioneer + 3 Explorer passes", "Logo on the website and signage", "Lead scans at your booth", "1 social post"] },
  { id: "strategic", name: "Strategic Partner", toronto: 20000, spots: "4 spots", best: true, plus: "Everything in Industry, plus:",
    features: ["10×20 booth", "2 Pioneer + 4 Explorer more passes", "A panel seat or lightning talk", "CEO dinner · 2 seats", "2 social posts and a newsletter feature"] },
  { id: "founding", name: "Founding Partner", toronto: 50000, spots: "1 only", plus: "Everything in Strategic, plus:",
    features: ["“Metatron Summit, presented by …” naming", "20×20 booth", "Welcome remarks on stage", "A fireside chat", "Logo on stage and in all emails", "CEO dinner · 5 seats", "4 social posts"] },
];

export const oneOffs = [
  { name: "Hackathon prize partner", toronto: 7500, text: "your name on the prizes for the best new Metatron Guardian apps." },
  { name: "Evening reception", toronto: 10000, text: "host the evening reception that closes Day 1." },
];

export const cad = (dollars: number) => "CA$" + dollars.toLocaleString("en-CA");
export const montreal = (toronto: number) => toronto / 2;
export const bothCities = (toronto: number) => Math.round(toronto * 1.5 * 0.85);
