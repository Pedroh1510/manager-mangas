import express from 'express';
import { ValidationError } from '../infra/errors.js';
import ChapterDownload from '../service/chapterDownload.js';
import ConnectorSwitch from '../service/connectorSwitch.js';
import CoverService from '../service/covers/index.js';
import MangaService from '../service/manga.js';
import mangasAdmController from './mangasAdmController.js';
import { sendCover } from './sendCover.js';

const mangasController = express();
export default mangasController;
/**
 * @swagger
 * tags:
 *   name: Manga
 *   description: Manga
 */

mangasController.use('/adm', mangasAdmController);

/**
 * @swagger
 * /mangas/plugins:
 *   get:
 *     tags: [Manga]
 *     description: list plugins
 *     parameters:
 *       - name: name
 *         in: query
 *         required: false
 *         type: string
 *     responses:
 *       200:
 *         description: Returns a list plugins
 */
mangasController.get('/plugins', async (req, res) => {
	const { name } = req.query;
	const response = await MangaService.listPlugins({ name });

	res.status(200).send(response);
});

/**
 * @swagger
 * /mangas/download:
 *   get:
 *     tags: [Manga]
 *     description: download pages
 *     parameters:
 *       - name: manga
 *         in: query
 *         required: true
 *         type: string
 *       - name: chapter
 *         in: query
 *         required: true
 *         type: string
 *       - name: idChapter
 *         in: query
 *         required: true
 *         type: string
 *       - name: pages
 *         in: query
 *         required: true
 *         schema:
 *           type: array
 *           required: true
 *           item:
 *             type: string
 *     responses:
 *       200:
 *         description: Returns a list pages
 *       502:
 *         description: The source served a blank chapter; it was blocked, not saved
 */
mangasController.get('/download', async (req, res) => {
	const { manga, chapter, pages, idChapter } = req.query;
	await ChapterDownload.downloadOrBlock({ chapter, manga, pages, idChapter });

	res.status(200).send();
});

/**
 * @swagger
 * /mangas/{idPlugin}:
 *   get:
 *     tags: [Manga]
 *     description: list mangas
 *     parameters:
 *       - name: idPlugin
 *         in: path
 *         required: true
 *         type: string
 *       - name: title
 *         in: query
 *         required: false
 *         type: string
 *     responses:
 *       200:
 *         description: Returns a list mangas
 */
mangasController.get('/:pluginId', async (req, res) => {
	const { pluginId } = req.params;
	const { title } = req.query;

	const mangas = await MangaService.listMangas({ pluginId, title });
	if (!mangas) return res.status(202).send();

	res.status(200).send(mangas);
});

/**
 * @swagger
 * /mangas/{idPlugin}/manga:
 *   get:
 *     tags: [Manga]
 *     description: list chapters manga
 *     parameters:
 *       - name: idPlugin
 *         in: path
 *         required: true
 *         type: string
 *       - name: mangaId
 *         in: query
 *         required: true
 *         type: string
 *     responses:
 *       200:
 *         description: Returns a list chapters
 */
mangasController.get('/:pluginId/manga', async (req, res) => {
	const { pluginId } = req.params;
	const { mangaId } = req.query;

	const chapters = await MangaService.listChapters({ mangaId, pluginId });
	res.status(200).send(chapters);
});

/**
 * @swagger
 * /mangas/{idPlugin}/cover/{idMangaPlugin}:
 *   get:
 *     tags: [Manga]
 *     description: cover of a catalog item, as a WebP at most 300px wide; a disabled connector serves only covers already stored
 *     parameters:
 *       - name: idPlugin
 *         in: path
 *         required: true
 *         type: string
 *       - name: idMangaPlugin
 *         in: path
 *         required: true
 *         type: string
 *     responses:
 *       200:
 *         description: image/webp
 *       400:
 *         description: Unknown plugin
 *       404:
 *         description: No cover for this item, or none stored while its connector is disabled
 */
mangasController.get('/:pluginId/cover/:idMangaPlugin', async (req, res) => {
	const { pluginId, idMangaPlugin } = req.params;
	if (!MangaService.hasConnector(pluginId)) {
		throw new ValidationError({
			message: `Plugin with id ${pluginId} not found`,
			action: 'Change plugin id',
		});
	}
	const key = { pluginId, idMangaPlugin };
	const isEnabled = await ConnectorSwitch.isConnectorEnabled(pluginId);
	const cover = isEnabled
		? await CoverService.getCatalogCover(key)
		: await CoverService.getCachedCatalogCover(key);
	sendCover(res, cover);
});

/**
 * @swagger
 * /mangas/{idPlugin}/pages:
 *   get:
 *     tags: [Manga]
 *     description: list pages
 *     parameters:
 *       - name: idPlugin
 *         in: path
 *         required: true
 *         type: string
 *       - name: chapterId
 *         in: query
 *         required: true
 *         type: string
 *     responses:
 *       200:
 *         description: Returns a list pages
 */
mangasController.get('/:pluginId/pages', async (req, res) => {
	const { pluginId } = req.params;
	const { chapterId } = req.query;
	const pages = await MangaService.listPages({ chapterId, pluginId });

	res.status(200).send(JSON.stringify(pages, null, 2));
});
