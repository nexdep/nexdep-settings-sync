/**
 * A matrix of yes/no choices: one row per subject, one radio button per
 * answer. Rows are added to a grid element with three columns.
 */

const HTML_NAMESPACE = "http://www.w3.org/1999/xhtml";

const ANSWERS = [true, false] as const;

export interface ChoiceLabels {
  yes: string;
  no: string;
}

export interface ChoiceRowOptions {
  /** Identifies the row; unique within the document. */
  name: string;
  label: string;
  /** Shows the row as part of the group above it. */
  indented?: boolean;
  onChange: (value: boolean) => void;
}

export interface ChoiceRow {
  /** Shows a choice; `null` leaves both answers unselected. */
  setValue(value: boolean | null): void;
}

export class ChoiceMatrix {
  private readonly doc: Document;

  constructor(
    private readonly grid: HTMLElement,
    private readonly labels: ChoiceLabels,
  ) {
    this.doc = grid.ownerDocument as Document;
    grid.replaceChildren();
    this.addHeading("");
  }

  /** Adds a row that names a group of rows, with the column titles. */
  addHeading(text: string): void {
    const heading = this.append("span", text);
    heading.style.fontWeight = "bold";
    for (const value of ANSWERS) {
      const title = this.append("span", this.answerLabel(value));
      title.style.justifySelf = "center";
      title.style.fontWeight = "bold";
    }
  }

  /** Adds text that spans the whole width of the matrix. */
  addNote(text: string): void {
    const note = this.append("span", text);
    note.style.gridColumn = "1 / -1";
    note.style.color = "#888";
    note.style.fontSize = "0.9em";
  }

  addRow(options: ChoiceRowOptions): ChoiceRow {
    const label = this.append("span", options.label);
    if (options.indented) label.style.paddingInlineStart = "16px";

    const radios = ANSWERS.map((value) => {
      const radio = this.append("input") as HTMLInputElement;
      radio.type = "radio";
      radio.name = options.name;
      radio.style.justifySelf = "center";
      radio.style.margin = "0";
      radio.setAttribute(
        "aria-label",
        `${options.label}: ${this.answerLabel(value)}`,
      );
      // Only fires on the radio the user selects
      radio.addEventListener("change", () => options.onChange(value));
      return radio;
    });

    return {
      setValue: (value) => {
        ANSWERS.forEach((answer, i) => (radios[i].checked = answer === value));
      },
    };
  }

  private answerLabel(value: boolean): string {
    return value ? this.labels.yes : this.labels.no;
  }

  private append(tag: string, text = ""): HTMLElement {
    // The settings window is a XUL document, so HTML needs its namespace
    const element = this.doc.createElementNS(
      HTML_NAMESPACE,
      tag,
    ) as HTMLElement;
    element.textContent = text;
    this.grid.append(element);
    return element;
  }
}
