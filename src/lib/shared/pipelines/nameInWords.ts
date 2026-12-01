/**
 * A stored name read as words, for display. A name equal to its id's last
 * segment is the one a package install falls back to when the package names
 * nothing, so it reads as words (`turn-order` as "Turn order"); any other name
 * is one a person or a package gave, and stays as written. Display only: the
 * stored row is never changed.
 */
export function nameInWords(name: string, slug: string): string {
	return name === slug.split("/").pop() ? humanizeName(name) : name
}

/** `turn-order` as "Turn order"; `turnOrder` as "Turn Order". */
export function humanizeName(key: string): string {
	return key
		.replace(/([a-z0-9])([A-Z])/g, "$1 $2")
		.replace(/[-_]/g, " ")
		.replace(/^./, (c) => c.toUpperCase())
}
