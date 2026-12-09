import { describe, expect, it } from "vitest";
import { soapAction, soapUrl, soapUrlPort } from "./soap-envelope";

const tbc = { link: "https://rm.example:8051/", notRequiredLicense: false };

describe("TOTVS URLs", () => {
  it("authenticates on IwsBase and checks the service on its own port", () => {
    expect(soapUrl(tbc, "wsDataServer", soapUrlPort("wsDataServer", "AUTENTICAACESSO"))).toBe("https://rm.example:8051/wsDataServer/IwsBase");
    expect(soapUrl(tbc, "wsDataServer", soapUrlPort("wsDataServer", "CHECKSERVICEACTIVITY"))).toBe(
      "https://rm.example:8051/wsDataServer/IwsDataServer"
    );
    expect(soapUrlPort("wsConsultaSQL", "REALIZARCONSULTASQL")).toBe("IwsConsultaSQL");
  });

  it("prefixes EduLicense when the TBC must not consume a license", () => {
    expect(soapUrl({ ...tbc, notRequiredLicense: true }, "wsDataServer", "MEX?wsdl")).toBe(
      "https://rm.example:8051/EduLicensewsDataServer/MEX?wsdl"
    );
  });

  it("keeps the IRMSServer contract in the CheckServiceActivity SOAPAction", () => {
    expect(soapAction("wsReport", "CHECKSERVICEACTIVITY")).toBe("http://www.totvs.com/IRMSServer/CheckServiceActivity");
    expect(soapAction("wsReport", "AUTENTICAACESSO")).toBe("http://www.totvs.com/IwsBase/AutenticaAcesso");
    expect(soapAction("wsProcess", "GETSCHEMA")).toBe("http://www.totvs.com/IwsProcess/GetSchema");
  });
});
