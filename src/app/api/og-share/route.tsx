import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";

export const runtime = "edge";

function clean(val: string | null, maxLen: number): string {
  return String(val || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const type = clean(searchParams.get("type"), 16).toLowerCase() || "series";
  const badge =
    clean(searchParams.get("badge"), 44) ||
    (type === "article"
      ? "UPSC & STATE PCS ANALYSIS"
      : type === "test"
      ? "LIVE CBT MOCK TEST"
      : type === "batch"
      ? "ONLINE BATCH"
      : "PRELIMS TEST SERIES");
  const title =
    clean(searchParams.get("title"), 110) ||
    (type === "test"
      ? "Bilingual CBT Mock Test"
      : type === "batch"
      ? "Foundation Batch"
      : "UPSC & State PCS Test Series");
  const sub = clean(searchParams.get("sub"), 150);
  const rawMeta = clean(searchParams.get("meta"), 220);
  const pills = rawMeta
    ? rawMeta
        .split("|")
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 4)
    : type === "article"
    ? ["UPSC & State PCS", "Bilingual (EN + HI)", "Prelims + Mains Analysis"]
    : type === "test"
    ? ["Bilingual (EN + HI)", "Instant Solutions", "Scorecard & PDFs"]
    : type === "batch"
    ? ["Structured Classes", "PDF Notes", "Expert Guidance"]
    : ["Bilingual CBT", "Instant Rank", "Solutions & PDFs"];
  const author = clean(searchParams.get("author"), 48);
  const dateLabel = clean(searchParams.get("date"), 24);
  const cta =
    clean(searchParams.get("cta"), 36) ||
    (type === "article"
      ? "Read Full Analysis →"
      : type === "test"
      ? "Click Here to Attempt Test →"
      : type === "batch"
      ? "Click Here to Visit Batch →"
      : "Click Here to Visit Series →");
  const price = clean(searchParams.get("price"), 20) || (type === "article" ? dateLabel : "");

  return new ImageResponse(
    (
      <div
        style={{
          width: "1200px",
          height: "630px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "linear-gradient(135deg, #08142E 0%, #0B1B3D 52%, #14347A 100%)",
          color: "#FFFFFF",
          padding: "52px 60px",
          fontFamily: "sans-serif",
          position: "relative",
        }}
      >
        {/* Top Saffron Accent Bar */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: "10px",
            background: "linear-gradient(90deg, #FF9933 0%, #FFB84D 60%, #E60000 100%)",
            display: "flex",
          }}
        />

        {/* Top Row: Category Badge + Price/Free Tag */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              background: "rgba(255, 153, 51, 0.16)",
              border: "1.5px solid rgba(255, 153, 51, 0.55)",
              color: "#FFCC80",
              borderRadius: "999px",
              padding: "10px 22px",
              fontSize: "20px",
              fontWeight: 800,
              letterSpacing: "1px",
              textTransform: "uppercase",
            }}
          >
            {badge}
          </div>

          {price ? (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                background:
                  price.toUpperCase() === "FREE" || price.toUpperCase() === "FREE DEMO"
                    ? "rgba(16, 185, 129, 0.22)"
                    : "rgba(255, 255, 255, 0.14)",
                border:
                  price.toUpperCase() === "FREE" || price.toUpperCase() === "FREE DEMO"
                    ? "1.5px solid rgba(52, 211, 153, 0.6)"
                    : "1.5px solid rgba(255, 255, 255, 0.28)",
                color:
                  price.toUpperCase() === "FREE" || price.toUpperCase() === "FREE DEMO"
                    ? "#6EE7B7"
                    : "#FFFFFF",
                borderRadius: "14px",
                padding: "10px 22px",
                fontSize: "24px",
                fontWeight: 900,
              }}
            >
              {price}
            </div>
          ) : (
            <div style={{ display: "flex" }} />
          )}
        </div>

        {/* Middle Content: Title + Subtitle + Info Pills */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "20px",
            marginTop: "10px",
            marginBottom: "10px",
          }}
        >
          <div
            style={{
              display: "flex",
              fontSize: title.length > 62 ? "44px" : "52px",
              fontWeight: 900,
              lineHeight: 1.18,
              color: "#FFFFFF",
              letterSpacing: "-0.5px",
            }}
          >
            {title}
          </div>

          {sub ? (
            <div
              style={{
                display: "flex",
                fontSize: "25px",
                fontWeight: 500,
                lineHeight: 1.4,
                color: "#CBD5E1",
              }}
            >
              {sub}
            </div>
          ) : null}

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "12px",
              marginTop: "6px",
            }}
          >
            {pills.map((pill, i) => (
              <div
                key={i}
                style={{
                  display: "flex",
                  alignItems: "center",
                  background: "rgba(255, 255, 255, 0.10)",
                  border: "1px solid rgba(255, 255, 255, 0.22)",
                  borderRadius: "12px",
                  padding: "10px 18px",
                  fontSize: "20px",
                  fontWeight: 700,
                  color: "#F1F5F9",
                }}
              >
                {pill}
              </div>
            ))}
          </div>
        </div>

        {/* Bottom Footer Row: Subtle Domain + Crisp Click Here to Visit Button */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "1px solid rgba(255, 255, 255, 0.16)",
            paddingTop: "24px",
            width: "100%",
          }}
        >
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "4px",
            }}
          >
            <div
              style={{
                display: "flex",
                fontSize: "20px",
                fontWeight: 800,
                color: "#E2E8F0",
                letterSpacing: "0.5px",
              }}
            >
              ETERNAL CIVIL ACADEMY
            </div>
            <div
              style={{
                display: "flex",
                fontSize: "17px",
                fontWeight: 600,
                color: author ? "#FDE68A" : "#94A3B8",
              }}
            >
              {author ? `Written by ${author} • www.eternalcivilacademy.com` : "www.eternalcivilacademy.com"}
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "#FF9933",
              color: "#0B1B3D",
              borderRadius: "16px",
              padding: "16px 32px",
              fontSize: "24px",
              fontWeight: 900,
              boxShadow: "0 10px 24px rgba(0, 0, 0, 0.25)",
            }}
          >
            {cta}
          </div>
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
      headers: {
        "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400",
      },
    }
  );
}
