import { readFileSync, writeFileSync } from 'fs';
import path from 'path';
import { test, expect as baseExpect, Locator } from 'fixtures';
import { acquireLock, releaseLock } from 'utils';

const file = path.join(__dirname, '38.expect.ts');

function load() {
    const resolved = require.resolve(file);
    delete require.cache[resolved];
    return require(file).default;
}

function unindent(snapshot: string) {
    const lines = snapshot.split('\n').filter(line => line.trim());
    if (!lines.length) return '';
    const min = Math.min(...lines.map(line => line.match(/^\s*/)?.[0].length ?? 0));
    return lines.map(line => line.slice(min)).join('\n');
}

async function addSite(locator: Locator) {
    const site = test.info().title;
    const saved = () => load().tradeInSection?.[site]?.trim();
    if (saved()) return saved();

    const snapshot = unindent(await locator.ariaSnapshot());
    const safe = snapshot.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
    const body = safe.split('\n').map(line => `            ${line}`).join('\n');
    const entry = `        ${site}: \`\n${body}\n        \`,`;

    await acquireLock('expect_38', 120000);
    try {
        if (saved()) return saved();
        const source = readFileSync(file, 'utf8');
        const at = source.lastIndexOf('\n    },');
        writeFileSync(file, source.slice(0, at) + '\n' + entry + source.slice(at));
        console.log(`[expects] added tradeInSection.${site}`);
        return snapshot;
    } finally {
        releaseLock('expect_38');
    }
}

export const expect = Object.assign((actual: any, message?: any) => {
    const matchers = baseExpect(actual, message);
    const compare = matchers.toMatchAriaSnapshot.bind(matchers);
    matchers.toMatchAriaSnapshot = async (expected?: string) => {
        const saved = expected?.trim();
        return compare(saved ? expected : await addSite(actual));
    };
    return matchers;
}, baseExpect) as typeof baseExpect;

export default {
    tradeInSection: {
        AT: `
            - img "Trade-In Service"
            - heading "Trade-In Service Hinzufügen Trade-In Service" [level=3]:
              - text: Trade-In Service
              - button "Hinzufügen Trade-In Service"
            - text: Tausche dein Altgerät ein und profitiere. Mehr erfahren
        `,
        AU: `
            - img "Trade In"
            - heading "Trade In" [level=3]
            - text: Learn more
            - button "Add Trade In"
        `,
        BE_FR: `
            - img "Reprise"
            - heading "Reprise service-item-title-tooltip Ajouter Reprise" [level=3]:
              - text: Reprise
              - img "service-item-title-tooltip":
                - img
              - button "Ajouter Reprise"
            - text: Échangez votre ancien appareil contre une remise immédiate sur votre commande
        `,
        BE: `
            - img "Inruilen"
            - heading "Inruilen service-item-title-tooltip Toevoegen Inruilen" [level=3]:
              - text: Inruilen
              - img "service-item-title-tooltip":
                - img
              - button "Toevoegen Inruilen"
            - text: Ruil je oude toestel in en ontvang direct voordeel op je nieuwe aankoop
        `,
        CA_FR: `
            - img "Trade In"
            - heading "Trade In" [level=3]
            - text: Produit à trade-in En savoir plus
            - button "Ajouter Trade In"
        `,
        CH_FR: `
            - img "Bonus de reprise"
            - heading "Bonus de reprise Ajouter Bonus de reprise" [level=3]:
              - text: Bonus de reprise
              - button "Ajouter Bonus de reprise"
            - text: Produit d'échange. Seul le paiement par carte de crédit/Paypal est possible
        `,
        CH: `
            - img "Eintauschbonus"
            - heading "Eintauschbonus Hinzufügen Eintauschbonus" [level=3]:
              - text: Eintauschbonus
              - button "Hinzufügen Eintauschbonus"
            - text: Eintauschprodukt. Nur Zahlung mit Kreditkarte/Paypal möglich
        `,
        CL: `
            - img "Recicla y Ahorra"
            - heading "Recicla y Ahorra Recicla y Ahorra" [level=3]:
              - text: Recicla y Ahorra
              - button "Recicla y Ahorra"
            - link "Más Información":
              - /url: https://www.samsung.com/cl/trade-in/
        `,
        CN: `
            - img "Tradein Category Icon"
            - heading "以旧换新" [level=4]
            - button "以旧换新"
            - text: 旧机抵价购新机，价格更优惠
            - button "服务说明"
        `,
        CO: `
            - img "Estreno y Entrego"
            - heading "Estreno y Entrego" [level=3]
            - text: Recibe una oferta por tu equipo actual Conce más
            - button "Estreno y Entrego"
        `,
        CZ: `
            - img "Trade-in"
            - heading "Trade-in" [level=3]
            - text: Odprodej nám své staré zařízení a ušetři!
            - button "Přidat Trade-in"
        `,
        DK: `
            - img "Inbytning"
            - heading "Inbytning" [level=3]
            - text: Byt dine gamle produkter ind, uanset producent, og få rabat!
            - button "Tilføj Inbytning"
        `,
        EE: `
            - img "Tagasiost"
            - heading "Tagasiost" [level=3]
            - text: Müü oma vana seade meile ja SÄÄSTA!
            - button "Lisa Tagasiost"
        `,
        FI: `
            - img "Vaihto"
            - heading "Vaihto" [level=3]
            - text: Hyvitystä minkä tahansa valmistajan laitteesta antaessasi vanhan laitteesi vaihdossa!
            - button "Lisää Vaihto"
        `,
        FR: `
            - img "Ajouter la reprise avec remise immédiate"
            - heading "Ajouter la reprise avec remise immédiate Ajouter la reprise avec remise immédiate" [level=3]:
              - text: Ajouter la reprise avec remise immédiate
              - button "Ajouter la reprise avec remise immédiate"
            - text: Échangez votre ancien appareil pour recevoir un rabais instantané sur votre commande En savoir plus
        `,
        GR: `
            - img "Trade In by Foxway"
            - heading "Trade In by Foxway service-item-title-tooltip Προσθήκη Trade In by Foxway" [level=3]:
              - text: Trade In by Foxway
              - img "service-item-title-tooltip":
                - img
              - button "Προσθήκη Trade In by Foxway"
            - text: Επωφεληθείτε επιστρέφοντας την παλιά σας συσκευή! Μάθετε περισσότερα
        `,
        HU: `
            - img "Készülékbeszámítás"
            - heading "Készülékbeszámítás Hozzáadás Készülékbeszámítás" [level=3]:
              - text: Készülékbeszámítás
              - button "Hozzáadás Készülékbeszámítás"
            - text: Számíttasd be régi készüléked! Tudj meg többet
        `,
    },
}
