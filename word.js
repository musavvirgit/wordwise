// Shared by the isolated content script and extension modules.
globalThis.WordwiseText = Object.freeze({
  cleanWord(value) {
    const word = String(value || "").normalize("NFKC")
      .replace(/[\u00ad\u200b\u2060\ufeff]/g, "")
      .replace(/[\u2010\u2011]/g, "-")
      .trim()
      .replace(/^[“”‘’"'.,!?;:()[\]{}]+|[“”‘’"'.,!?;:()[\]{}]+$/g, "")
      .normalize("NFC");
    // English dictionary lookups may include borrowed words such as café.
    if (!/^[\p{Script=Latin}\p{M}]+(?:['’\-][\p{Script=Latin}\p{M}]+)*$/u.test(word) || word.length > 64)
      throw new Error("Select one English word (up to 64 letters).");
    return word.toLowerCase().replaceAll("’", "'");
  }
});
