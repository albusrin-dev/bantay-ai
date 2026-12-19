import fs from "node:fs";
const hosted = process.env.VERCEL === "1" || process.env.NEXT_PUBLIC_BANTAY_DEMO === "1";
if (hosted) {
  const items = ["demo", "prior"].map(id => {
    fs.copyFileSync("assets/" + id + ".mp4", "public/samples/" + id + ".mp4");
    const raw = fs.readFileSync("assets/" + id + ".ready.json", "utf8");
    fs.writeFileSync("public/samples/" + id + ".json", raw);
    const {name,date,duration,demo,status} = JSON.parse(raw);
    return {id,name,date,duration,demo,status};
  });
  fs.writeFileSync("public/samples/library.json", JSON.stringify({ai:false,items}));
}
export default {
  env: { NEXT_PUBLIC_BANTAY_DEMO: hosted ? "1" : "0" },
  devIndicators: false,
  poweredByHeader: false,
};
