import { Box, Button } from "@mui/material";
import { Upload } from "@mui/icons-material";

import {
    CollectionPermission
} from "@pelicanplatform/web-client";
import PathBreadcrumbs from "../PathBreadcrumbs";
import PermissionIcon from "../PermissionIcon";

interface ClientMetadataProps {
    namespace?: string | null;
    /** The directory being shown, relative to the namespace, such as `/data`. Empty at its root. */
    directoryPath?: string | null;
    /** Called with the full path of a directory above the current one when it is clicked. */
    onNavigate?: (path: string) => void;
    permissions?: CollectionPermission[];
    onUpload?: () => void;
}

/**
 * A small metadata row with the path of the directory being shown as breadcrumbs, and the
 * caller's permissions there.
 */
function ClientMetadata({ namespace, directoryPath, onNavigate, onUpload, permissions = [] }: ClientMetadataProps) {
    return (
        <Box display={"flex"} alignItems={"end"} justifyContent={"space-between"} gap={2}>
            <Box minWidth={0}>
                {namespace && (
                    <PathBreadcrumbs
                        rootPath={namespace}
                        path={`${namespace}${directoryPath ?? ""}`}
                        onClick={onNavigate}
                    />
                )}
            </Box>
            <Box>
                {permissions.map((permission, index) => (
                    <PermissionIcon key={index} permission={permission} />
                ))}
            </Box>
            <Box display={"flex"} alignItems={"center"} gap={1}>
                {onUpload && permissions.includes('create') && (
                    <Button variant="outlined" size="small" startIcon={<Upload />} onClick={onUpload}>
                        Upload
                    </Button>
                )}
            </Box>
        </Box>
    );
}

export default ClientMetadata;
