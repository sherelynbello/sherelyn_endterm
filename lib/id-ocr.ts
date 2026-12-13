import type { MemberRole } from "@/lib/university-store";

export interface IdScanResult {
  detectedId: string | null;
  detectedRole: MemberRole | null;
  detectedCourse: string | null;
  isUniversityId: boolean;
  rawText: string;
}

interface TesseractStatic {
  recognize: (
    image: string | HTMLCanvasElement,
    lang: string
  ) => Promise<{ data: { text: string } }>;
}

declare global {
  interface Window {
    Tesseract?: TesseractStatic;
    BarcodeDetector?: new (options?: { formats?: string[] }) => {
      detect: (
        image: ImageBitmapSource
      ) => Promise<Array<{ rawValue?: string }>>;
    };
  }
}

let tesseractLoadPromise: Promise<TesseractStatic | null> | null = null;

function loadTesseract(): Promise<TesseractStatic | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  if (tesseractLoadPromise) return tesseractLoadPromise;

  tesseractLoadPromise = new Promise((resolve) => {
    const script = document.createElement("script");
    script.src =
      "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
    script.async = true;
    script.onload = () => resolve(window.Tesseract ?? null);
    script.onerror = () => resolve(null);
    document.head.appendChild(script);
  });

  return tesseractLoadPromise;
}

function loadImageElement(dataUrl: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

function detectCourseOrDepartment(
  text: string,
  role: MemberRole | null
): string | null {
  const upper = text.toUpperCase();

  // Explicit faculty college/department matches (aligned with FACULTY_DEPARTMENT_OPTIONS)
  const facultyMatches: Array<{ keywords: string[]; value: string }> = [
    {
      keywords: [
        "COMPUTER STUDIES",
        "COLLEGE OF COMPUTER",
        "INFORMATION SYSTEMS",
        "INFORMATION TECHNOLOGY",
        "COMPUTER SCIENCE",
        "BSIS",
        "BSIT",
        "BSCS",
        "CCS",
      ],
      value: "College of Computer Studies",
    },
    {
      keywords: [
        "ENGINEERING",
        "BSCE",
        "BSECE",
        "BSEE",
        "BSME",
        "COE",
      ],
      value: "College of Engineering & Technology",
    },
    {
      keywords: ["ARTS & SCIENCES", "ARTS AND SCIENCES", "CAS"],
      value: "College of Arts & Sciences",
    },
    {
      keywords: ["EDUCATION", "BSED", "BEED", "COED"],
      value: "College of Education",
    },
    {
      keywords: ["BUSINESS", "ACCOUNTANCY", "BSBA", "BSA", "CBA"],
      value: "College of Business & Accountancy",
    },
    {
      keywords: ["NURSING", "HEALTH SCIENCES", "BSN", "CON"],
      value: "College of Nursing & Health Sciences",
    },
    {
      keywords: ["MUSIC", "PERFORMING ARTS"],
      value: "College of Music & Performing Arts",
    },
    {
      keywords: ["PHYSICAL EDUCATION", "ATHLETICS"],
      value: "Physical Education & Athletics Department",
    },
  ];

  // Student course / program abbreviations & full names
  const studentCourses: Array<{ keywords: string[]; value: string }> = [
    {
      keywords: ["BSIS", "BS INFORMATION SYSTEMS", "BACHELOR OF SCIENCE IN INFORMATION SYSTEMS"],
      value: "BS Information Systems",
    },
    {
      keywords: ["BSIT", "BS INFORMATION TECHNOLOGY", "BACHELOR OF SCIENCE IN INFORMATION TECHNOLOGY"],
      value: "BS Information Technology",
    },
    {
      keywords: ["BSCS", "BS COMPUTER SCIENCE", "BACHELOR OF SCIENCE IN COMPUTER SCIENCE"],
      value: "BS Computer Science",
    },
    {
      keywords: ["BSA", "BS ACCOUNTANCY", "BACHELOR OF SCIENCE IN ACCOUNTANCY"],
      value: "BS Accountancy",
    },
    {
      keywords: ["BSBA", "BS BUSINESS ADMINISTRATION", "BUSINESS ADMINISTRATION"],
      value: "BS Business Administration",
    },
    {
      keywords: ["BSN", "BS NURSING", "BACHELOR OF SCIENCE IN NURSING"],
      value: "BS Nursing",
    },
    {
      keywords: ["BSCE", "CIVIL ENGINEERING"],
      value: "BS Civil Engineering",
    },
    {
      keywords: ["BSECE", "ELECTRONICS ENGINEERING"],
      value: "BS Electronics Engineering",
    },
    {
      keywords: ["BSED", "SECONDARY EDUCATION"],
      value: "BSEd",
    },
    {
      keywords: ["BEED", "ELEMENTARY EDUCATION"],
      value: "BEEd",
    },
  ];

  const staffOffices: Array<{ keywords: string[]; value: string }> = [
    { keywords: ["EQUIPMENT CONTROL"], value: "Equipment Control Office" },
    { keywords: ["REGISTRAR"], value: "Registrar's Office" },
    { keywords: ["LIBRARY"], value: "University Library" },
    { keywords: ["ACCOUNTING", "FINANCE"], value: "Accounting & Finance Office" },
    { keywords: ["DRRM", "DISASTER RISK"], value: "DRRM Office" },
    { keywords: ["MAINTENANCE"], value: "Maintenance & Facilities Office" },
    { keywords: ["IT OFFICE", "MIS"], value: "IT & MIS Office" },
  ];

  if (role === "Staff") {
    for (const entry of staffOffices) {
      if (entry.keywords.some((kw) => upper.includes(kw))) {
        return entry.value;
      }
    }
  }

  for (const entry of studentCourses) {
    if (entry.keywords.some((kw) => upper.includes(kw))) {
      return entry.value;
    }
  }

  for (const entry of facultyMatches) {
    if (entry.keywords.some((kw) => upper.includes(kw))) {
      return entry.value;
    }
  }

  // Fallback: explicit labeled line like "COURSE: BSCS" or "DEPARTMENT: ..."
  const labeled = text.match(
    /(?:COURSE|PROGRAM|DEPARTMENT|DEPT|OFFICE|COLLEGE)\s*[:\-]\s*([^\r\n]{2,60})/i
  );
  if (labeled?.[1]) {
    return labeled[1].trim();
  }

  return null;
}

function parseIdText(text: string): IdScanResult {
  const upper = text.toUpperCase();
  const hasJdjsBrand =
    upper.includes("JDJS") ||
    upper.includes("LEARN GROW ACHIEVE");
  const hasIdLabel = /\bID\s*(?:NO\.?|NUMBER|NUM|#)?\b/.test(upper);
  const hasRole =
    upper.includes("FACULTY") ||
    upper.includes("STUDENT") ||
    upper.includes("STAFF");

  let detectedRole: MemberRole | null = null;
  if (upper.includes("FACULTY")) {
    detectedRole = "Faculty";
  } else if (upper.includes("STAFF")) {
    detectedRole = "Staff";
  } else if (upper.includes("STUDENT")) {
    detectedRole = "Student";
  }

  const detectedCourse = detectCourseOrDepartment(text, detectedRole);

  // Prefer explicit "ID NUMBER 20261234" / "ID NO. 20261234" match first
  const labeledMatch = upper.match(
    /ID\s*(?:NO\.?|NUMBER|NUM|#|:)?\s*[:\-]?\s*(\d{4,10})/
  );
  if (labeledMatch?.[1]) {
    const isUniversityId = hasJdjsBrand && (hasIdLabel || hasRole);
    return {
      detectedId: labeledMatch[1],
      detectedRole,
      detectedCourse,
      isUniversityId,
      rawText: text,
    };
  }

  // Next prefer typical university ID numbers starting with 20xx (6-10 digits)
  const yearIdMatch = upper.match(/\b(20\d{4,8})\b/);
  if (yearIdMatch?.[1]) {
    const isUniversityId = hasJdjsBrand && (hasIdLabel || hasRole);
    return {
      detectedId: yearIdMatch[1],
      detectedRole,
      detectedCourse,
      isUniversityId,
      rawText: text,
    };
  }

  // Fallback: any 6-10 digit number on the card
  const genericIdMatch = upper.match(/\b(\d{6,10})\b/);
  if (genericIdMatch?.[1]) {
    const isUniversityId = hasJdjsBrand && (hasIdLabel || hasRole);
    return {
      detectedId: genericIdMatch[1],
      detectedRole,
      detectedCourse,
      isUniversityId,
      rawText: text,
    };
  }

  return {
    detectedId: null,
    detectedRole,
    detectedCourse,
    isUniversityId: false,
    rawText: text,
  };
}

export async function scanUniversityIdImage(
  dataUrl: string
): Promise<IdScanResult> {
  const img = await loadImageElement(dataUrl);
  let qrText = "";

  // 1. Try native QR detection if supported by the browser
  if (img && typeof window !== "undefined" && window.BarcodeDetector) {
    try {
      const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
      const codes = await detector.detect(img);
      qrText = codes
        .map((c) => c.rawValue ?? "")
        .filter(Boolean)
        .join(" ");
    } catch {
      // Ignore QR detection failures and continue with OCR
    }
  }

  // 2. Run client-side OCR (with 2x upscaling for crisp small text)
  let ocrText = "";
  const tesseract = await loadTesseract();
  if (tesseract && img) {
    try {
      const canvas = document.createElement("canvas");
      const scale = img.naturalWidth < 900 ? 2 : 1;
      canvas.width = Math.max(1, img.naturalWidth * scale);
      canvas.height = Math.max(1, img.naturalHeight * scale);
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      }

      const timeoutPromise = new Promise<null>((resolve) =>
        setTimeout(() => resolve(null), 15_000)
      );
      const ocrResult = await Promise.race([
        tesseract.recognize(ctx ? canvas : dataUrl, "eng"),
        timeoutPromise,
      ]);

      if (ocrResult && "data" in ocrResult) {
        ocrText = ocrResult.data.text ?? "";
      }
    } catch {
      // Graceful fallback if OCR fails
    }
  }

  const combinedText = `${qrText}\n${ocrText}`.trim();
  return parseIdText(combinedText);
}
