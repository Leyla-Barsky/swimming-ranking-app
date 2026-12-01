
const fs = require('fs');
const path = require('path');

function mergeAllDataSources() {
    console.log('מתחיל מיזוג תוצאות שחייה...');

    const resultsPath = path.join(__dirname, 'client', 'public', 'loglig_results.json');
    const outputPath = path.join(__dirname, 'client', 'public', 'master_swimming_database.json');

    if (!fs.existsSync(resultsPath)) {
        throw new Error('קובץ loglig_results.json לא נמצא.');
    }

    if (!fs.existsSync(outputPath)) {
        throw new Error('המאגר הראשי לא נמצא. לא מבצע מיזוג.');
    }

    const logligResults = JSON.parse(fs.readFileSync(resultsPath, 'utf8'));
    const existingResults = JSON.parse(fs.readFileSync(outputPath, 'utf8'));

    if (!Array.isArray(logligResults) || !Array.isArray(existingResults)) {
        throw new Error('אחד מקובצי הנתונים אינו מערך תקין. לא בוצע שינוי.');
    }

    // שומרים את כל הרשומות הקיימות ללא שינוי.
    const mergedResults = [...existingResults];

    // מזהי התוצאות שכבר קיימים במאגר.
    const existingIds = new Set(
        existingResults
            .map(item => item && item.result_id)
            .filter(Boolean)
    );

    const addedIds = new Set();
    let addedCount = 0;
    let skippedInvalid = 0;
    let skippedDuplicate = 0;

    for (const item of logligResults) {
        if (
            !item ||
            !item.result_id ||
            !item.swimmer ||
            !item.swimmer.first_name ||
            !item.time ||
            item.time === '-'
        ) {
            skippedInvalid++;
            continue;
        }

        if (existingIds.has(item.result_id) || addedIds.has(item.result_id)) {
            skippedDuplicate++;
            continue;
        }

        mergedResults.push(item);
        addedIds.add(item.result_id);
        addedCount++;
    }

    // יוצרים גיבוי חדש עם שם ייחודי, בלי לדרוס גיבויים קיימים.
    const timestamp = new Date()
        .toISOString()
        .replace(/[:.]/g, '-');

    const backupPath = outputPath + `.before_merge_${timestamp}.bak`;

    fs.copyFileSync(outputPath, backupPath);

    // כותבים לקובץ זמני לפני החלפת המאגר.
    const tempPath = outputPath + `.tmp_${process.pid}`;

    try {
        fs.writeFileSync(
            tempPath,
            JSON.stringify(mergedResults, null, 2),
            'utf8'
        );

        fs.renameSync(tempPath, outputPath);
    } catch (error) {
        if (fs.existsSync(tempPath)) {
            fs.unlinkSync(tempPath);
        }
        throw error;
    }

    console.log('מיזוג הסתיים בהצלחה.');
    console.log(`רשומות קיימות: ${existingResults.length}`);
    console.log(`תוצאות Loglig שנוספו: ${addedCount}`);
    console.log(`כפילויות שדולגו: ${skippedDuplicate}`);
    console.log(`רשומות לא תקינות שדולגו: ${skippedInvalid}`);
    console.log(`סה"כ רשומות במאגר: ${mergedResults.length}`);
    console.log(`גיבוי נוצר: ${backupPath}`);
}

try {
    mergeAllDataSources();
} catch (error) {
    console.error('המיזוג נכשל:', error.message);
    process.exitCode = 1;
}
