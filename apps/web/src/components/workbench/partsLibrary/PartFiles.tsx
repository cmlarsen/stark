import {
  type EnvironmentId,
  STUDIO_PART_FILE,
  STUDIO_PART_FILE_MAX_BYTES,
  type StudioLibraryPart,
} from "@t3tools/contracts";
import { FileTextIcon, PlusIcon, XIcon } from "lucide-react";
import { type ReactNode, useRef } from "react";

import { useAssetUrlState } from "~/assets/assetUrls";
import { Button } from "../../ui/button";
import { toastManager } from "../../ui/toast";
import { GROUP_LABEL } from "../studioLayout";

const IMAGE = /\.(?:png|jpe?g|webp|gif)$/i;

/** The picked files a part can keep; each other one is named in a toast. */
function usable(files: ReadonlyArray<File>): ReadonlyArray<File> {
  return files.filter((file) => {
    const reason = !STUDIO_PART_FILE.test(file.name)
      ? "Use PDF, PNG, JPEG, WebP or GIF files."
      : file.size > STUDIO_PART_FILE_MAX_BYTES
        ? "The limit is 25 MB."
        : null;
    if (reason !== null)
      toastManager.add({ type: "error", title: `Cannot add ${file.name}`, description: reason });
    return reason === null;
  });
}

function FileTile(props: {
  readonly name: string;
  readonly picture: ReactNode;
  readonly url: string | null;
  readonly onRemove: () => void;
}) {
  const body = (
    <>
      <span className="flex aspect-4/3 w-full items-center justify-center overflow-hidden rounded-md border border-border bg-muted">
        {props.picture}
      </span>
      <span className="truncate text-xs text-foreground">{props.name}</span>
    </>
  );
  return (
    <li className="group/file relative min-w-0">
      {props.url === null ? (
        <span className="flex min-w-0 flex-col gap-1">{body}</span>
      ) : (
        <a
          href={props.url}
          target="_blank"
          rel="noreferrer"
          className="flex min-w-0 flex-col gap-1 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        >
          {body}
        </a>
      )}
      <span className="absolute top-1 right-1 opacity-0 group-focus-within/file:opacity-100 group-hover/file:opacity-100">
        <Button
          variant="outline"
          size="icon-xs"
          aria-label={`Remove ${props.name}`}
          onClick={props.onRemove}
        >
          <XIcon aria-hidden="true" />
        </Button>
      </span>
    </li>
  );
}

/** A file the part has: an image as itself, a datasheet as a page; either opens. */
function KeptFile(props: {
  readonly environmentId: EnvironmentId;
  readonly home: string;
  readonly file: StudioLibraryPart["files"][number];
  readonly onRemove: () => void;
}) {
  const { home, file } = props;
  const asset = useAssetUrlState(
    props.environmentId,
    { _tag: "draft-workspace-file", cwd: home, path: `${home}/files/${file.name}` },
    String(file.size),
  );
  const url = asset._tag === "Success" ? asset.url : null;
  return (
    <FileTile
      name={file.name}
      url={url}
      onRemove={props.onRemove}
      picture={
        IMAGE.test(file.name) && url !== null ? (
          <img src={url} alt="" className="size-full object-contain" />
        ) : (
          <FileTextIcon aria-hidden="true" className="size-5 text-muted-foreground" />
        )
      }
    />
  );
}

/** A part's datasheets and images: those it has, and those picked for a part not added yet. */
export function PartFiles(props: {
  readonly environmentId: EnvironmentId;
  readonly part: StudioLibraryPart | null;
  readonly waiting: ReadonlyArray<File>;
  readonly busy: boolean;
  readonly onAdd: (files: ReadonlyArray<File>) => void;
  readonly onRemove: (name: string) => void;
}) {
  const { part } = props;
  const picker = useRef<HTMLInputElement>(null);
  const add = (files: FileList | null) => {
    const picked = usable(Array.from(files ?? []));
    if (picked.length > 0) props.onAdd(picked);
  };
  return (
    <div
      className="flex min-w-0 flex-col gap-2"
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes("Files")) event.preventDefault();
      }}
      onDrop={(event) => {
        event.preventDefault();
        add(event.dataTransfer.files);
      }}
    >
      <span className={GROUP_LABEL}>Datasheets and images</span>
      {(part?.files.length ?? 0) + props.waiting.length === 0 ? null : (
        <ul className="grid grid-cols-4 gap-2">
          {part?.files.map((file) => (
            <KeptFile
              key={file.name}
              environmentId={props.environmentId}
              home={part.home}
              file={file}
              onRemove={() => props.onRemove(file.name)}
            />
          ))}
          {props.waiting.map((file) => (
            <FileTile
              key={file.name}
              name={file.name}
              url={null}
              onRemove={() => props.onRemove(file.name)}
              picture={<FileTextIcon aria-hidden="true" className="size-5 text-muted-foreground" />}
            />
          ))}
        </ul>
      )}
      <div>
        <Button
          variant="outline"
          size="sm"
          disabled={props.busy}
          onClick={() => picker.current?.click()}
        >
          <PlusIcon aria-hidden="true" />
          {props.busy ? "Adding…" : "Add files…"}
        </Button>
        <input
          ref={picker}
          type="file"
          multiple
          hidden
          aria-label="Datasheets and images"
          accept=".pdf,.png,.jpg,.jpeg,.webp,.gif"
          onChange={(event) => {
            add(event.currentTarget.files);
            event.currentTarget.value = "";
          }}
        />
      </div>
    </div>
  );
}
