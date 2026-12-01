
const axios = require('axios');
const cheerio = require('cheerio');
const fs = require('fs');

const ASSOCIATION_FILE = 'association_competitions.json';
const LOGLIG_FILE = 'loglig_competitions.json';
const CALENDAR_URL = 'https://isr.org.il/Competitions.ASP';

function makeAbsoluteUrl(src, pageUrl) {
    try {
        return new URL(src, pageUrl).href;
    } catch {
        return null;
    }
}

function isRegulationUrl(url) {
    return !!url && url.includes('ShowLeagueDoc');
}

function isCompetitionUrl(url) {
    if (!url) return false;
    try {
        const parsedUrl = new URL(url);
        return (
            parsedUrl.hostname.includes('loglig.com') &&
            !isRegulationUrl(url) &&
            !parsedUrl.pathname.toLowerCase().endsWith('.pdf')
        );
    } catch {
        return false;
    }
}

async function discoverAssociationCompetitions() {
    console.log('מחפש תחרויות חדשות בלוח איגוד השחייה...');

    const response = await axios.get(CALENDAR_URL, {
        headers: {
            'User-Agent': 'Mozilla/5.0'
        },
        timeout: 30000
    });

    const $ = cheerio.load(response.data);
    const discovered = new Map();

    $('a[href*="compID"]').each((index, element) => {
        const href = $(element).attr('href');
        const url = makeAbsoluteUrl(href, CALENDAR_URL);

        if (!url) return;

        let id;
        try {
            id = Number(new URL(url).searchParams.get('compID'));
        } catch {
            return;
        }

        const title = $(element).text().trim();

        if (!id || !title) return;

        discovered.set(id, {
            id,
            title,
            url,
            source: 'ISR_Association'
        });
    });

    const existing = fs.existsSync(ASSOCIATION_FILE)
        ? JSON.parse(fs.readFileSync(ASSOCIATION_FILE, 'utf8'))
        : [];

    const merged = new Map();

    for (const comp of existing) {
        merged.set(Number(comp.id), comp);
    }

    for (const comp of discovered.values()) {
        const old = merged.get(comp.id) || {};
        merged.set(comp.id, {
            ...old,
            ...comp
        });
    }

    const competitions = [...merged.values()];

    fs.writeFileSync(
        ASSOCIATION_FILE,
        JSON.stringify(competitions, null, 2),
        'utf8'
    );

    console.log(`נמצאו ${discovered.size} תחרויות בלוח.`);
    console.log(`סה"כ ${competitions.length} תחרויות ברשימה המאוחדת.`);

    return competitions;
}

async function scrapeAssociationIframes() {
    try {
        const competitions = await discoverAssociationCompetitions();

        console.log('מחפש קישורי Loglig ותקנונים...');

        const logligCompetitions = [];

        for (let i = 0; i < competitions.length; i++) {
            const comp = competitions[i];

            try {
                console.log(`\n[${i + 1}/${competitions.length}] ${comp.title}`);

                const response = await axios.get(comp.url, {
                    headers: {
                        'User-Agent':
                            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
                    },
                    timeout: 30000
                });

                const $ = cheerio.load(response.data);

                const regulationLinks = [];
                $('a[href*="ShowLeagueDoc"]').each((index, element) => {
                    const href = $(element).attr('href');
                    const absoluteUrl = makeAbsoluteUrl(href, comp.url);
                    if (absoluteUrl && !regulationLinks.includes(absoluteUrl)) {
                        regulationLinks.push(absoluteUrl);
                    }
                });

                const iframeLinks = [];
                $('iframe').each((index, element) => {
                    const src = $(element).attr('src');
                    if (!src) return;

                    const absoluteUrl = makeAbsoluteUrl(src, comp.url);
                    if (absoluteUrl && !iframeLinks.includes(absoluteUrl)) {
                        iframeLinks.push(absoluteUrl);
                    }
                });

                const competitionUrls = iframeLinks.filter(isCompetitionUrl);
                const iframeRegulations = iframeLinks.filter(isRegulationUrl);

                const regulationUrl =
                    regulationLinks[0] || iframeRegulations[0] || null;

                const logligUrl = competitionUrls[0] || null;

                if (logligUrl) console.log('  נמצא עמוד תחרות Loglig.');
                if (regulationUrl) console.log('  נמצא קישור לתקנון.');

                if (logligUrl || regulationUrl) {
                    logligCompetitions.push({
                        ...comp,
                        associationUrl: comp.url,
                        logligUrl,
                        regulationUrl,
                        source: 'Loglig_Iframe'
                    });
                }
            } catch (err) {
                console.log(`  שגיאה בקריאת התחרות: ${err.message}`);
            }
        }

        const existingLoglig = fs.existsSync(LOGLIG_FILE)
            ? JSON.parse(fs.readFileSync(LOGLIG_FILE, 'utf8'))
            : [];

        const mergedLoglig = new Map();

        for (const comp of existingLoglig) {
            const key = comp.id != null
                ? String(comp.id)
                : comp.associationUrl || comp.url;

            if (key) mergedLoglig.set(key, comp);
        }

        for (const comp of logligCompetitions) {
            const key = comp.id != null
                ? String(comp.id)
                : comp.associationUrl || comp.url;

            const old = mergedLoglig.get(key) || {};

            mergedLoglig.set(key, {
                ...old,
                ...comp,
                logligUrl: comp.logligUrl || old.logligUrl || null,
                regulationUrl: comp.regulationUrl || old.regulationUrl || null
            });
        }

        const finalCompetitions = [...mergedLoglig.values()];

        fs.writeFileSync(
            LOGLIG_FILE,
            JSON.stringify(finalCompetitions, null, 2),
            'utf8'
        );

        console.log('\n================================');
        console.log('סריקת התחרויות הסתיימה!');
        console.log(`תחרויות שנבדקו: ${competitions.length}`);
        console.log(`תחרויות עם קישור חדש שנמצא: ${logligCompetitions.length}`);
        console.log(`סה"כ רשומות בקובץ Loglig: ${finalCompetitions.length}`);
        console.log('================================');
    } catch (error) {
        console.error('שגיאה בסריקה:', error.message);
    }
}

scrapeAssociationIframes();
