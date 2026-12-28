import { BugIcon } from "lucide-react";

import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { openProblemReport } from "./problemReportStore";

/** Report a problem in a project's toolbar, where the sidebar with its own row is often folded. */
export function ReportProblemButton() {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Report a problem…"
            onClick={openProblemReport}
          />
        }
      >
        <BugIcon aria-hidden="true" />
      </TooltipTrigger>
      <TooltipPopup side="bottom">Report a problem</TooltipPopup>
    </Tooltip>
  );
}
