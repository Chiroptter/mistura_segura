"""Exporta a planilha do projeto para JSON e para uso local no site."""

from __future__ import annotations

import json
import re
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET


HERE = Path(__file__).resolve().parent
WORKBOOK = HERE.parent / "banco_dados_produtos_limpeza.xlsx"
MAIN_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
PKG_REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships"
NS = {"m": MAIN_NS}

PRODUCT_FIELDS = {
    "code": "Código",
    "name": "Produto (nome popular)",
    "category": "Categoria",
    "function": "Função principal",
    "physicalForm": "Forma física",
    "activeCode": "Ativo principal (código)",
    "activeName": "Ativo principal (nome)",
    "concentration": "Concentração do ativo (%)",
    "classCode": "Classe principal (código)",
    "className": "Classe principal (nome)",
    "secondaryClassCode": "Classe secundária (código)",
    "surfactant": "Contém tensoativo",
    "phMin": "pH mín.",
    "phMax": "pH máx.",
    "hazard": "Perigo principal",
    "ghs": "Pictogramas GHS (códigos)",
    "inhalationRisk": "Risco por inalação",
    "ingestionRisk": "Risco por ingestão",
    "skinEyesRisk": "Risco pele / olhos",
    "labelUse": "Uso / diluição no rótulo",
    "summary": "Explicação simples (1 frase)",
    "reference": "Marca de referência (FDS)",
    "sourceUrl": "Link da Fonte",
}

SUBSTANCE_FIELDS = {
    "code": "Código",
    "name": "Nome",
    "formula": "Fórmula",
    "cas": "CAS",
    "classCode": "Classe (código)",
    "className": "Classe (nome)",
    "physicalState": "Estado físico",
    "hazard": "Perigo principal",
}

CLASS_FIELDS = {
    "code": "Código",
    "name": "Nome técnico",
    "commonName": "Nome 'popular'",
    "description": "O que é",
    "examples": "Exemplos em produtos",
}

RULE_FIELDS = {
    "code": "Código",
    "classA": "Classe A (código)",
    "classB": "Classe B (código)",
    "classAName": "Classe A (nome)",
    "classBName": "Classe B (nome)",
    "resultType": "Tipo de resultado",
    "formed": "O que se forma",
    "severity": "Gravidade",
    "equation": "Equação / reação",
    "healthRisks": "Riscos à saúde (curto)",
    "whatToDo": "O que fazer (curto)",
    "observation": "Observação / ressalva",
}

IMAGE_BY_PRODUCT = {
    "P01": "assets/bleach-product.jpg",
    "P02": "assets/vinegar.jpg",
    "P03": "assets/disinfectant.jpg",
    "P04": "assets/detergent.jpg",
    "P05": "assets/alcohol-product.jpg",
    "P06": "assets/glass-cleaner.jpg",
    "P07": "assets/multiuse-cleaner.jpg",
    "P08": "assets/degreaser.jpg",
    "P09": "assets/bleach-product.jpg",
    "P10": "assets/acid.jpg",
    "P11": "assets/caustic-product.jpg",
    "P12": "assets/oven-cleaner.jpg",
    "P13": "assets/powder-soap-washer.jpg",
    "P14": "assets/liquid-laundry-soap.jpg",
    "P15": "assets/bar-soap.jpg",
    "P16": "assets/softener.jpg",
    "P17": "assets/hydrogen-peroxide.jpg",
    "P18": "assets/hydrogen-peroxide.jpg",
    "P19": "assets/bicarbonate.jpg",
}

IMAGE_BY_CLASS = {
    "C01": "assets/bleach-product.jpg",
    "C02": "assets/acid.jpg",
    "C03": "assets/vinegar.jpg",
    "C04": "assets/caustic-product.jpg",
    "C05": "assets/cleaner.jpg",
    "C06": "assets/bicarbonate.jpg",
    "C07": "assets/hydrogen-peroxide.jpg",
    "C08": "assets/alcohol-product.jpg",
    "C10": "assets/detergent.jpg",
    "C11": "assets/disinfectant.jpg",
    "C12": "assets/multiuse-cleaner.jpg",
}


def column_index(cell_ref: str) -> int:
    letters = re.match(r"[A-Z]+", cell_ref).group(0)
    number = 0
    for letter in letters:
        number = number * 26 + ord(letter) - ord("A") + 1
    return number - 1


def load_shared_strings(archive: zipfile.ZipFile) -> list[str]:
    root = ET.fromstring(archive.read("xl/sharedStrings.xml"))
    return ["".join(text.text or "" for text in item.iter(f"{{{MAIN_NS}}}t")) for item in root]


def workbook_sheets(archive: zipfile.ZipFile) -> dict[str, str]:
    workbook = ET.fromstring(archive.read("xl/workbook.xml"))
    relationships = ET.fromstring(archive.read("xl/_rels/workbook.xml.rels"))
    targets = {item.get("Id"): item.get("Target") for item in relationships.findall(f"{{{PKG_REL_NS}}}Relationship")}
    sheets = {}
    for sheet in workbook.find(f"{{{MAIN_NS}}}sheets"):
        rel_id = sheet.get(f"{{{REL_NS}}}id")
        target = targets[rel_id].lstrip("/")
        if not target.startswith("xl/"):
            target = f"xl/{target}"
        sheets[sheet.get("name")] = target
    return sheets


def read_rows(archive: zipfile.ZipFile, sheet_path: str, shared: list[str]) -> list[list[str]]:
    root = ET.fromstring(archive.read(sheet_path))
    rows: list[list[str]] = []
    for row in root.findall(".//m:sheetData/m:row", NS):
        cells: list[str] = []
        for cell in row.findall("m:c", NS):
            index = column_index(cell.get("r", "A1"))
            while len(cells) <= index:
                cells.append("")
            value = cell.find("m:v", NS)
            if cell.get("t") == "s" and value is not None and value.text:
                cells[index] = shared[int(value.text)]
            elif cell.get("t") == "inlineStr":
                inline = cell.find("m:is", NS)
                cells[index] = "".join(text.text or "" for text in inline.iter(f"{{{MAIN_NS}}}t")) if inline is not None else ""
            elif value is not None and value.text:
                cells[index] = value.text
        rows.append(cells)
    return rows


def normalize_table(rows: list[list[str]], fields: dict[str, str]) -> list[dict[str, str]]:
    header_index = next(index for index, row in enumerate(rows) if "Código" in row)
    headers = [value.strip() for value in rows[header_index]]
    result = []
    for row in rows[header_index + 1 :]:
        if not row or not row[0].strip():
            continue
        raw = {headers[index]: row[index].strip() if index < len(row) else "" for index in range(len(headers))}
        item = {key: raw.get(column, "") for key, column in fields.items()}
        result.append(item)
    return result


def export() -> None:
    if not WORKBOOK.exists():
        raise FileNotFoundError(f"Planilha do projeto não encontrada: {WORKBOOK}")

    with zipfile.ZipFile(WORKBOOK) as archive:
        shared = load_shared_strings(archive)
        sheets = workbook_sheets(archive)
        data = {
            "products": normalize_table(read_rows(archive, sheets["Produtos"], shared), PRODUCT_FIELDS),
            "substances": normalize_table(read_rows(archive, sheets["Substâncias"], shared), SUBSTANCE_FIELDS),
            "classes": normalize_table(read_rows(archive, sheets["Classes"], shared), CLASS_FIELDS),
            "rules": normalize_table(read_rows(archive, sheets["Incompatibilidades"], shared), RULE_FIELDS),
        }

    for product in data["products"]:
        product["image"] = IMAGE_BY_PRODUCT.get(
            product["code"], IMAGE_BY_CLASS.get(product["classCode"], "assets/cleaner.jpg")
        )

    json_text = json.dumps(data, ensure_ascii=False, indent=2)
    (HERE / "dados.json").write_text(json_text + "\n", encoding="utf-8")
    compact = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    (HERE / "dados.js").write_text(f"window.MISTURA_DATA = {compact};\n", encoding="utf-8")
    print(f"Exportados: {len(data['products'])} produtos, {len(data['substances'])} substâncias, "
          f"{len(data['classes'])} classes e {len(data['rules'])} regras.")


if __name__ == "__main__":
    export()
