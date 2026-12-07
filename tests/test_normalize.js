const { lang } = require('./harness');

// Load normalize.js through the shared harness
const sb = lang.load({}, ['normalize']);

function assert(condition, message) {
    if (!condition) {
        console.error('❌ AssertionError:', message);
        process.exit(1);
    }
}

function assertEquals(actual, expected, message) {
    if (actual !== expected) {
        console.error(`❌ AssertionError: ${message}`);
        console.error(`   Expected: ${expected}`);
        console.error(`   Actual:   ${actual}`);
        process.exit(1);
    }
}

console.log('Running tests for normalize.js...');

// Broken allergen repairs:
assertEquals(
    sb.normalize("Beef soup with egg pancakes/ACLM) next course").text,
    "Beef soup with egg pancakes(ACLM) next course",
    "Should repair /ACLM)"
);

assertEquals(
    sb.normalize("Carrot cream soup/GLM) main dish(AFO)").text,
    "Carrot cream soup(GLM) main dish(AFO)",
    "Should repair /GLM)"
);

assertEquals(
    sb.normalize("bread roll/A) next").text,
    "bread roll(A) next",
    "Should repair /A)"
);

// Unclosed allergen paren mid-text (missing ')' after the code, GH issue #29):
assertEquals(
    sb.normalize("Soup(GLM  Salad with ham next dish(ALM)").text,
    "Soup(GLM) Salad with ham next dish(ALM)",
    "Should close unclosed allergen paren before next dish text"
);

assertEquals(
    sb.normalize("salad(ACLMKuchen").text,
    "salad(ACLMKuchen",
    "Should NOT close unclosed paren when no whitespace separates code from text"
);

// Non-allergen unclosed paren stays untouched:
assertEquals(
    sb.normalize("Salat (mit Käse und Schinken(ALM)").text,
    "Salat (mit Käse und Schinken(ALM)",
    "Should not touch unclosed non-allergen paren"
);

assertEquals(
    sb.normalize("Mango- curry with rice(A/F/N)").text,
    "Mango- curry with rice(AFN)",
    "Should repair (A/F/N)"
);

// Non-allergen paren PRESERVED (not split):
assertEquals(
    sb.normalize("Boeuf Stroganoff(Beef) mit Spätzle").text,
    "Boeuf Stroganoff(Beef) mit Spätzle",
    "Should preserve non-allergen paren"
);

assertEquals(
    sb.normalize("Riz Casimir (turkey curry, pineapple)").text,
    "Riz Casimir (turkey curry, pineapple)",
    "Should preserve non-allergen paren with text"
);

// Note parking:
const r1 = sb.normalize("Kürbiscremesuppe / Pumpkin cream Achtung Änderung Frisches Grillhendl mit Semmel (A)");
assert(r1.notes.length > 0 && !r1.text.includes("Achtung Änderung"), "Should extract 'Achtung Änderung'");

const r2 = sb.normalize("KNAPP Pizza mit Schinken (AGM)                        !!!ACHTUNG!!!  DIE ABHOLUNG IST IM OG.");
assert(r2.notes.length > 0 && !r2.text.includes("ABHOLUNG"), "Should extract 'ABHOLUNG' note");

// isValidAllergen:
assert(sb.isValidAllergen('ACLM') === true, "ACLM is valid allergen");
assert(sb.isValidAllergen('GLM') === true, "GLM is valid allergen");
assert(sb.isValidAllergen('Beef') === false, "Beef is not valid allergen");
assert(sb.isValidAllergen('HLOF Koriander') === false, "HLOF Koriander is not valid allergen");

console.log('✅ All tests passed!');
process.exit(0);